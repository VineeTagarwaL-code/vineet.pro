import { loadTriggers } from "@/lib/instagram/triggers";

export const dynamic = "force-static";

export async function GET() {
  const triggers = await loadTriggers();
  return Response.json(
    triggers.map(({ slug, reelCode, keywords, followGate, url }) => ({
      slug,
      reel: reelCode,
      keywords,
      followGate,
      url,
    })),
  );
}
