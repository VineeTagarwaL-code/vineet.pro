import type { Metadata } from "next";
import { PostHeader } from "@/components/writing/mdx-ui";
import { formatShareDate, loadShare, shareSlugs } from "@/lib/share";

export const dynamicParams = false;

export function generateStaticParams() {
  return shareSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const { meta } = await loadShare(params.slug);
  return {
    title: `${meta.title} · vineet`,
    description: meta.description,
    openGraph: { title: meta.title, description: meta.description },
  };
}

export default async function SharePage({
  params,
}: {
  params: { slug: string };
}) {
  const { Content, meta } = await loadShare(params.slug);

  return (
    <>
      <PostHeader
        eyebrow="shared"
        title={meta.title}
        date={formatShareDate(meta.date)}
        tags={meta.tags}
      />
      <Content />
    </>
  );
}
