import crypto from "node:crypto";
import {
  handleComment,
  handleMessaging,
  sweepMedia,
} from "@/lib/instagram/flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type WebhookBody = {
  object?: string;
  entry?: {
    id: string;
    changes?: {
      field: string;
      value: {
        id: string;
        text?: string;
        from?: { id: string; username?: string };
        media?: { id: string };
      };
    }[];
    messaging?: {
      sender: { id: string };
      recipient: { id: string };
      message?: { text?: string; is_echo?: boolean };
      postback?: { payload?: string; title?: string };
    }[];
  }[];
};

export function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const expected = process.env.IG_VERIFY_TOKEN;
  if (
    expected &&
    params.get("hub.mode") === "subscribe" &&
    params.get("hub.verify_token") === expected
  ) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

function validSignature(raw: string, header: string | null): boolean {
  const secret = process.env.IG_APP_SECRET;
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = Buffer.from(
    `sha256=${crypto.createHmac("sha256", secret).update(raw).digest("hex")}`,
  );
  const given = Buffer.from(header);
  return (
    given.length === expected.length && crypto.timingSafeEqual(given, expected)
  );
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return new Response("Invalid signature", { status: 401 });
  }

  let body: WebhookBody;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  if (body.object !== "instagram")
    return new Response("Ignored", { status: 200 });

  const jobs: Promise<void>[] = [];
  for (const entry of body.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const v = change.value;
      console.log(
        JSON.stringify({
          scope: "instagram",
          event: "webhook_change",
          field: change.field,
          comment: v.id,
          media: v.media?.id ?? null,
          from: v.from?.id ?? null,
          text: v.text?.slice(0, 40) ?? null,
        }),
      );
      if (change.field !== "comments" || !v.from || v.text === undefined)
        continue;
      const event = {
        igUserId: entry.id,
        commentId: v.id,
        mediaId: v.media?.id,
        fromId: v.from.id,
        text: v.text,
      };
      jobs.push(
        handleComment(event).finally(() =>
          sweepMedia(event.igUserId, event.mediaId),
        ),
      );
    }
    for (const m of entry.messaging ?? []) {
      jobs.push(
        handleMessaging({
          igUserId: entry.id,
          senderId: m.sender.id,
          postbackPayload: m.postback?.payload,
          text: m.message?.text,
          isEcho: m.message?.is_echo,
        }),
      );
    }
  }

  const results = await Promise.allSettled(jobs);
  for (const r of results) {
    if (r.status === "rejected") {
      console.error(
        JSON.stringify({
          scope: "instagram",
          event: "handler_failed",
          error: String(r.reason),
        }),
      );
    }
  }
  return new Response("OK", { status: 200 });
}
