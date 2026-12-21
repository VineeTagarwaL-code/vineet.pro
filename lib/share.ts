import fs from "node:fs";
import path from "node:path";
import type { ComponentType } from "react";

export type ShareMeta = {
  title: string;
  description: string;
  date: string;
  tags?: string[];
};

export type ShareTrigger = {
  reel?: string | string[];
  keywords?: string[];
  anyComment?: boolean;
  followGate?: boolean;
  url?: string;
  opener?: string;
  openerButton?: string;
  followPrompt?: string;
  followButton?: string;
  profileButton?: string;
  delivery?: string;
  linkButton?: string;
  publicReplies?: string[] | false;
};

const SHARE_DIR = path.join(process.cwd(), "content", "share");

export function shareSlugs(): string[] {
  return fs
    .readdirSync(SHARE_DIR)
    .filter((file) => file.endsWith(".mdx"))
    .map((file) => file.replace(/\.mdx$/, ""));
}

export async function loadShare(slug: string): Promise<{
  Content: ComponentType;
  meta: ShareMeta;
  trigger?: ShareTrigger;
}> {
  const mod = await import(`../content/share/${slug}.mdx`);
  return { Content: mod.default, meta: mod.share, trigger: mod.trigger };
}

export async function allShares(): Promise<(ShareMeta & { slug: string })[]> {
  const shares = await Promise.all(
    shareSlugs().map(async (slug) => ({
      slug,
      ...(await loadShare(slug)).meta,
    })),
  );
  return shares.sort((a, b) => b.date.localeCompare(a.date));
}

export function formatShareDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
