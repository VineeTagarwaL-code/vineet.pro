import Link from "next/link";
import type { Metadata } from "next";
import { allShares, formatShareDate } from "@/lib/share";

export const metadata: Metadata = {
  title: "shared · vineet",
  description: "Resource lists, notes and links I've shared.",
};

export default async function ShareIndex() {
  const shares = await allShares();

  return (
    <div className="mt-6">
      <div className="font-jetbrain text-xs uppercase tracking-[0.25em] text-[#cba6f7] mb-3">
        shared
      </div>
      <h1 className="font-grotesk text-4xl md:text-5xl font-bold tracking-tight text-zinc-100 leading-[1.05]">
        Links and notes I&apos;ve shared.
      </h1>
      <p className="text-zinc-400 mt-4 max-w-[520px] text-[17px]">
        Study lists and resources from my videos, all in one place.
      </p>

      <div className="mt-12 space-y-3">
        {shares.map((s) => (
          <Link
            key={s.slug}
            href={`/s/${s.slug}`}
            className="group block rounded-2xl border border-white/5 bg-[#181825] p-6 transition hover:border-[#cba6f7]/40 hover:bg-[#1e1e2e]"
          >
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-grotesk text-xl md:text-2xl font-semibold text-zinc-100 transition group-hover:text-[#cba6f7]">
                {s.title}
              </h2>
              <span className="font-jetbrain shrink-0 text-xs text-zinc-500">
                {formatShareDate(s.date)}
              </span>
            </div>
            <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">
              {s.description}
            </p>
            {s.tags && s.tags.length > 0 && (
              <div className="font-jetbrain mt-4 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                {s.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full border border-white/10 px-2.5 py-0.5 text-[#a6adc8]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
          </Link>
        ))}
      </div>
    </div>
  );
}
