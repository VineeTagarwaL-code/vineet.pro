import crypto from "node:crypto";
import { handleComment } from "@/lib/instagram/flow";
import { isCommentClaimed, releaseComment } from "@/lib/instagram/store";
import {
  findMediaId,
  getAccountIds,
  listComments,
} from "@/lib/instagram/graph";
import {
  commentHasKeyword,
  findTrigger,
  loadTriggers,
  reelCodeFromUrl,
} from "@/lib/instagram/triggers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const PRIVATE_REPLY_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function authorized(header: string | null): boolean {
  const secret = process.env.IG_BACKFILL_SECRET;
  if (!secret || !header) return false;
  const expected = Buffer.from(`Bearer ${secret}`);
  const given = Buffer.from(header);
  return (
    given.length === expected.length && crypto.timingSafeEqual(given, expected)
  );
}

export async function POST(req: Request) {
  if (!authorized(req.headers.get("authorization"))) {
    return new Response("Not found", { status: 404 });
  }

  const { slug, reel, dryRun, force, all } = (await req
    .json()
    .catch(() => ({}))) as {
    slug?: string;
    reel?: string;
    dryRun?: boolean;
    force?: boolean;
    all?: boolean;
  };
  const trigger = slug ? findTrigger(await loadTriggers(), slug) : null;
  const reelCode = reel
    ? reelCodeFromUrl(reel) ?? reel
    : trigger?.reelCodes.length === 1
      ? trigger.reelCodes[0]
      : null;
  if (trigger && trigger.reelCodes.length > 1 && !reel) {
    return Response.json(
      {
        error: "this trigger has several reels; pass one as reel",
        reels: trigger.reelCodes,
      },
      { status: 400 },
    );
  }
  if (!trigger || !reelCode || !trigger.reelCodes.includes(reelCode)) {
    return Response.json(
      { error: "no reel-scoped trigger for that slug" },
      { status: 400 },
    );
  }

  let igUserId: string | null = null;
  let mediaId: string | null = null;
  for (const id of await getAccountIds()) {
    mediaId = await findMediaId(id, reelCode);
    if (mediaId) {
      igUserId = id;
      break;
    }
  }
  if (!igUserId || !mediaId) {
    return Response.json({ error: "reel not found" }, { status: 404 });
  }

  const now = Date.now();
  const comments = await listComments(mediaId);
  if (all) {
    const rows = [];
    for (const c of comments) {
      if (!c.from || c.from.id === igUserId) continue;
      rows.push({
        at: c.timestamp,
        user: c.from.username ?? c.from.id,
        text: c.text ?? "",
        matched: trigger.keywords.some((k) => commentHasKeyword(c.text ?? "", k)),
        answered: await isCommentClaimed(c.id),
      });
    }
    return Response.json({ slug: trigger.slug, total: rows.length, comments: rows });
  }
  const matches = comments.filter(
    (c) =>
      c.from &&
      c.from.id !== igUserId &&
      c.text !== undefined &&
      trigger.keywords.some((k) => commentHasKeyword(c.text!, k)),
  );

  const results = [];
  for (const c of matches) {
    const row = { at: c.timestamp, user: c.from!.username ?? c.from!.id };
    if (now - new Date(c.timestamp).getTime() > PRIVATE_REPLY_WINDOW_MS) {
      results.push({ ...row, result: "too old" });
      continue;
    }
    if (dryRun) {
      results.push({ ...row, result: "would replay" });
      continue;
    }
    try {
      if (force) await releaseComment(c.id);
      await handleComment({
        igUserId,
        commentId: c.id,
        mediaId,
        fromId: c.from!.id,
        text: c.text!,
      });
      results.push({ ...row, result: "handled" });
    } catch (err) {
      results.push({ ...row, result: `failed: ${String(err)}` });
    }
  }

  console.log(
    JSON.stringify({
      scope: "instagram",
      event: "backfill",
      slug: trigger.slug,
      matches: matches.length,
      dryRun: Boolean(dryRun),
    }),
  );
  return Response.json({ slug: trigger.slug, matches: results });
}
