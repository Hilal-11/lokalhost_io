"use client";

import { MediaSphere } from "./media-sphere";
import { photoItems } from "./demo-data";

/** Portfolio demo: a dark stage with a headline and CTA passed as `children`. */
export default function MediaSpherePortfolioDemo() {
  return (
    <div className="w-full overflow-hidden rounded-xl">
      <MediaSphere
        items={photoItems}
        aria-label="Photography portfolio"
        autoRotateSpeed={3}
        maxBlur={6}
        minOpacity={0.2}
        className="h-[min(70vh,600px)] bg-neutral-950 dark:bg-neutral-950"
      >
        {/* Soft scrim keeps the headline readable over the photos. */}
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_50%_42%_at_center,rgba(10,10,10,0.82),transparent)]" />
        <div className="relative flex max-w-md flex-col items-center px-6 text-center">
          <span className="text-[11px] font-medium uppercase tracking-[0.22em] text-white/60">Selected work · 2019 — 2026</span>
          <h2 className="mt-3 font-serif text-4xl leading-[1.05] tracking-tight text-white sm:text-5xl">Light, land &amp; quiet places</h2>
          <p className="mt-3 text-[14px] leading-relaxed text-white/65">Landscape photography from twelve countries. Drag to wander through the archive.</p>
          <button
            type="button"
            className="group mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[13.5px] font-medium text-neutral-950 shadow-[0_8px_30px_rgba(0,0,0,0.25)] transition-transform duration-200 hover:scale-[1.03] active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            View the portfolio
            <span aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5">→</span>
          </button>
        </div>
      </MediaSphere>
    </div>
  );
}
