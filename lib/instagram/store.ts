const DAY = 60 * 60 * 24;

async function redis<T = unknown>(...command: (string | number)[]): Promise<T> {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token =
    process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Error("Upstash Redis env vars are not set");
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command.map(String)),
    cache: "no-store",
  });
  const json = (await res.json()) as { result?: T; error?: string };
  if (!res.ok || json.error)
    throw new Error(
      `Redis ${command[0]} failed: ${json.error ?? res.statusText}`,
    );
  return json.result as T;
}

async function setOnce(key: string, ttlDays: number): Promise<boolean> {
  return (
    (await redis<string | null>("SET", key, "1", "NX", "EX", ttlDays * DAY)) ===
    "OK"
  );
}

export const claimComment = (commentId: string) =>
  setOnce(`ig:comment:${commentId}`, 8);

export async function isCommentClaimed(commentId: string): Promise<boolean> {
  return (await redis<number>("EXISTS", `ig:comment:${commentId}`)) === 1;
}

export async function releaseComment(commentId: string): Promise<void> {
  await redis("DEL", `ig:comment:${commentId}`);
}

export async function claimSweep(mediaId: string): Promise<boolean> {
  return (
    (await redis<string | null>(
      "SET",
      `ig:sweep:${mediaId}`,
      "1",
      "NX",
      "EX",
      120,
    )) === "OK"
  );
}

export const claimOpener = (slug: string, userId: string) =>
  setOnce(`ig:opener:${slug}:${userId}`, 30);

export async function releaseOpener(
  slug: string,
  userId: string,
): Promise<void> {
  await redis("DEL", `ig:opener:${slug}:${userId}`);
}

export async function setPending(userId: string, slug: string): Promise<void> {
  await redis("SET", `ig:pending:${userId}`, slug, "EX", 7 * DAY);
}

export async function getPending(userId: string): Promise<string | null> {
  return redis<string | null>("GET", `ig:pending:${userId}`);
}

export async function clearPending(userId: string): Promise<void> {
  await redis("DEL", `ig:pending:${userId}`);
}

export async function cached(
  key: string,
  ttlDays: number,
  load: () => Promise<string | null>,
): Promise<string | null> {
  const hit = await redis<string | null>("GET", key);
  if (hit !== null) return hit;
  const value = await load();
  if (value !== null) await redis("SET", key, value, "EX", ttlDays * DAY);
  return value;
}
