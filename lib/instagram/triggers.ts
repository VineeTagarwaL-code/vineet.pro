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
  reelCode: string | null;
  keywords: string[];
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
  if (!Array.isArray(t.keywords) || t.keywords.length === 0) {
    throw new Error(
      `[instagram] ${slug}: trigger.keywords must list at least one keyword`,
    );
  }
  const reelCode = t.reel ? reelCodeFromUrl(t.reel) : null;
  if (t.reel && !reelCode) {
    throw new Error(
      `[instagram] ${slug}: trigger.reel "${t.reel}" is not an Instagram reel or post URL`,
    );
  }
  return {
    slug,
    title,
    reelCode,
    keywords: t.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean),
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
    for (const k of t.keywords) {
      const key = `${t.reelCode ?? "*"}::${k}`;
      const other = owners.get(key);
      if (other && other !== t.slug) {
        const scope = t.reelCode ? `reel ${t.reelCode}` : "any post";
        throw new Error(
          `[instagram] keyword "${k}" is used by ${other} and ${t.slug} on ${scope}; add a reel URL to one of them or change the keyword`,
        );
      }
      owners.set(key, t.slug);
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

export function matchTrigger(
  triggers: ResolvedTrigger[],
  reelCode: string | null,
  text: string,
): ResolvedTrigger | null {
  const hits = (t: ResolvedTrigger) =>
    t.keywords.some((k) => commentHasKeyword(text, k));
  if (reelCode) {
    const onReel = triggers.find((t) => t.reelCode === reelCode && hits(t));
    if (onReel) return onReel;
  }
  return triggers.find((t) => t.reelCode === null && hits(t)) ?? null;
}

export function findTrigger(
  triggers: ResolvedTrigger[],
  slug: string,
): ResolvedTrigger | null {
  return triggers.find((t) => t.slug === slug) ?? null;
}
