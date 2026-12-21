import { loadShare, shareSlugs, type ShareTrigger } from "@/lib/share";

const SITE_URL = "https://www.vineet.pro";

const DEFAULT_PUBLIC_REPLIES = [
  "Sent! Check your DMs 📩",
  "Check your inbox 👀",
  "Just sent it over, check your DMs 🙌",
  "Done! It's in your DMs ✨",
];

export type ResolvedTrigger = {
  slug: string;
  title: string;
  reelCodes: string[];
  keywords: string[];
  anyComment: boolean;
  followGate: boolean;
  url: string;
  opener: string;
  openerButton: string;
  followPrompt: string;
  followButton: string;
  profileButton: string;
  delivery: string;
  linkButton: string;
  publicReplies: string[];
};

export function reelCodeFromUrl(url: string): string | null {
  const match = url.match(
    /instagram\.com\/(?:[^/]+\/)?(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/,
  );
  return match ? match[1] : null;
}

function resolve(
  slug: string,
  title: string,
  t: ShareTrigger,
): ResolvedTrigger {
  const anyComment = t.anyComment === true;
  const keywords = t.keywords ?? [];
  if (!anyComment && keywords.length === 0) {
    throw new Error(
      `[instagram] ${slug}: trigger.keywords must list at least one keyword`,
    );
  }
  const reels = t.reel === undefined ? [] : [t.reel].flat();
  const reelCodes = reels.map((url) => {
    const code = reelCodeFromUrl(url);
    if (!code) {
      throw new Error(
        `[instagram] ${slug}: trigger.reel "${url}" is not an Instagram reel or post URL`,
      );
    }
    return code;
  });
  if (anyComment && reelCodes.length === 0) {
    throw new Error(
      `[instagram] ${slug}: trigger.anyComment needs a trigger.reel, or it would answer every comment on every post`,
    );
  }
  return {
    slug,
    title,
    reelCodes,
    keywords: keywords.map((k) => k.trim().toLowerCase()).filter(Boolean),
    anyComment,
    followGate: t.followGate ?? true,
    url: t.url ?? `${SITE_URL}/s/${slug}`,
    opener:
      t.opener ??
      "Hey! Glad you tapped in. Just confirm below, and it's all yours.",
    openerButton: t.openerButton ?? "Send me the link",
    followPrompt:
      t.followPrompt ?? "Almost there! Follow me first, then tap below 👇",
    followButton: t.followButton ?? "I followed ✅",
    profileButton: t.profileButton ?? "Open my profile",
    delivery: t.delivery ?? "Legend! Here you go :)",
    linkButton: t.linkButton ?? "Give me access",
    publicReplies:
      t.publicReplies === false
        ? []
        : t.publicReplies ?? DEFAULT_PUBLIC_REPLIES,
  };
}

export function validateTriggers(triggers: ResolvedTrigger[]): void {
  const owners = new Map<string, string>();
  for (const t of triggers) {
    if (t.anyComment) {
      for (const code of t.reelCodes) {
        const key = `${code}::<any comment>`;
        const other = owners.get(key);
        if (other && other !== t.slug) {
          throw new Error(
            `[instagram] ${other} and ${t.slug} both answer any comment on reel ${code}`,
          );
        }
        owners.set(key, t.slug);
      }
    }
    const scopes = t.reelCodes.length ? t.reelCodes : [null];
    for (const k of t.keywords) {
      for (const code of scopes) {
        const key = `${code ?? "*"}::${k}`;
        const other = owners.get(key);
        if (other && other !== t.slug) {
          const scope = code ? `reel ${code}` : "any post";
          throw new Error(
            `[instagram] keyword "${k}" is used by ${other} and ${t.slug} on ${scope}; add a reel URL to one of them or change the keyword`,
          );
        }
        owners.set(key, t.slug);
      }
    }
  }
}

let cache: Promise<ResolvedTrigger[]> | null = null;

export function loadTriggers(): Promise<ResolvedTrigger[]> {
  cache ??= (async () => {
    const triggers: ResolvedTrigger[] = [];
    for (const slug of shareSlugs()) {
      const { meta, trigger } = await loadShare(slug);
      if (trigger) triggers.push(resolve(slug, meta.title, trigger));
    }
    validateTriggers(triggers);
    return triggers;
  })();
  return cache;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function commentHasKeyword(text: string, keyword: string): boolean {
  const re = new RegExp(
    `(^|[^\\p{L}\\p{N}])${escapeRegex(keyword)}($|[^\\p{L}\\p{N}])`,
    "iu",
  );
  return re.test(text);
}

function keywordHit(t: ResolvedTrigger, text: string): boolean {
  return t.keywords.some((k) => commentHasKeyword(text, k));
}

export function triggerMatches(t: ResolvedTrigger, text: string): boolean {
  return t.anyComment || keywordHit(t, text);
}

export function matchTrigger(
  triggers: ResolvedTrigger[],
  reelCode: string | null,
  text: string,
): ResolvedTrigger | null {
  const hits = (t: ResolvedTrigger) => keywordHit(t, text);
  if (reelCode) {
    const onReel =
      triggers.find((t) => t.reelCodes.includes(reelCode) && hits(t)) ??
      triggers.find((t) => t.reelCodes.includes(reelCode) && t.anyComment);
    if (onReel) return onReel;
  }
  return triggers.find((t) => t.reelCodes.length === 0 && hits(t)) ?? null;
}

export function findTrigger(
  triggers: ResolvedTrigger[],
  slug: string,
): ResolvedTrigger | null {
  return triggers.find((t) => t.slug === slug) ?? null;
}
