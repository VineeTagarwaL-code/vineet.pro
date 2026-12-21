import { loadTriggers } from "@/lib/instagram/triggers";

export const dynamic = "force-static";

export async function GET() {
  const triggers = await loadTriggers();
  return Response.json(
    triggers.map(({ slug, reelCodes, keywords, anyComment, followGate, url }) => ({
      slug,
      reels: reelCodes,
      keywords,
      anyComment,
      followGate,
      url,
    })),
  );
}
