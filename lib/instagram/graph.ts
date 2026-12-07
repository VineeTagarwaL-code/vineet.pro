const GRAPH_HOST = process.env.IG_GRAPH_HOST ?? "graph.facebook.com";
const GRAPH_VERSION = process.env.IG_GRAPH_VERSION ?? "v27.0";

export class GraphError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown,
  ) {
    super(message);
  }
}

function token(): string {
  const t = process.env.IG_ACCESS_TOKEN;
  if (!t) throw new Error("IG_ACCESS_TOKEN is not set");
  return t;
}

async function graph<T>(
  path: string,
  init: {
    method?: "GET" | "POST";
    query?: Record<string, string>;
    body?: unknown;
  } = {},
): Promise<T> {
  const url = new URL(`https://${GRAPH_HOST}/${GRAPH_VERSION}/${path}`);
  for (const [k, v] of Object.entries(init.query ?? {}))
    url.searchParams.set(k, v);
  const res = await fetch(url, {
    method: init.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token()}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const msg =
      (json as { error?: { message?: string } } | null)?.error?.message ??
      res.statusText;
    throw new GraphError(
      `Graph ${init.method ?? "GET"} /${path} failed: ${msg}`,
      res.status,
      json,
    );
  }
  return json as T;
}

export type Button =
  | { type: "web_url"; url: string; title: string }
  | { type: "postback"; payload: string; title: string };

type Recipient = { id: string } | { comment_id: string };

export function sendText(igUserId: string, recipient: Recipient, text: string) {
  return graph(`${igUserId}/messages`, {
    method: "POST",
    body: { recipient, message: { text } },
  });
}

export function sendButtons(
  igUserId: string,
  recipient: Recipient,
  text: string,
  buttons: Button[],
) {
  return graph(`${igUserId}/messages`, {
    method: "POST",
    body: {
      recipient,
      message: {
        attachment: {
          type: "template",
          payload: { template_type: "button", text, buttons },
        },
      },
    },
  });
}

export function replyToComment(commentId: string, message: string) {
  return graph(`${commentId}/replies`, { method: "POST", query: { message } });
}

export function getMediaShortcode(mediaId: string) {
  return graph<{ shortcode?: string; permalink?: string }>(mediaId, {
    query: { fields: "shortcode,permalink" },
  });
}

export function getUsername(igUserId: string) {
  return graph<{ username: string }>(igUserId, {
    query: { fields: "username" },
  });
}

type Page<T> = {
  data?: T[];
  paging?: { cursors?: { after?: string }; next?: string };
};

async function allPages<T>(
  path: string,
  query: Record<string, string>,
  stop?: (item: T) => boolean,
): Promise<T[]> {
  const items: T[] = [];
  let after: string | undefined;
  do {
    const page = await graph<Page<T>>(path, {
      query: { ...query, limit: "50", ...(after ? { after } : {}) },
    });
    for (const item of page.data ?? []) {
      items.push(item);
      if (stop?.(item)) return items;
    }
    after = page.paging?.next ? page.paging.cursors?.after : undefined;
  } while (after);
  return items;
}

export async function getAccountIds() {
  return (
    await allPages<{ id: string }>("me/assigned_instagram_accounts", {
      fields: "id",
    })
  ).map((a) => a.id);
}

export async function findMediaId(igUserId: string, shortcode: string) {
  const media = await allPages<{ id: string; shortcode?: string }>(
    `${igUserId}/media`,
    { fields: "id,shortcode" },
    (m) => m.shortcode === shortcode,
  );
  return media.find((m) => m.shortcode === shortcode)?.id ?? null;
}

export type MediaComment = {
  id: string;
  text?: string;
  timestamp: string;
  from?: { id: string; username?: string };
  replies?: { data?: Omit<MediaComment, "replies">[] };
};

export async function listComments(mediaId: string) {
  const fields = "id,text,timestamp,from{id,username}";
  const top = await allPages<MediaComment>(`${mediaId}/comments`, {
    fields: `${fields},replies{${fields}}`,
  });
  return top.flatMap((c) => [c, ...(c.replies?.data ?? [])]);
}

export function getFollowStatus(igsid: string) {
  return graph<{ is_user_follow_business?: boolean }>(igsid, {
    query: { fields: "is_user_follow_business" },
  });
}
