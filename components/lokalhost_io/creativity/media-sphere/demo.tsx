"use client";

import { MediaSphere } from "./media-sphere";
import { labItems } from "./demo-data";

/** Hero demo: the sphere on top, a serif headline below — a "floating archive" landing section. */
export default function MediaSphereDemo() {
  return (
    <div className="w-full overflow-hidden rounded-xl bg-[#F8F7F4] dark:bg-neutral-950">
      <MediaSphere
        items={labItems}
        aria-label="Scientific research archive"
        className="h-[min(64vh,560px)]"
      />
      <div className="mx-auto max-w-xl px-6 pb-14 pt-2 text-center">
        <h2 className="font-serif text-3xl tracking-tight text-neutral-900 sm:text-[2.6rem] sm:leading-[1.1] dark:text-neutral-50">
          Built for scientific research
        </h2>
        <p className="mt-3 text-[15px] text-neutral-500 dark:text-neutral-400">
          Rich scientific artifacts, fully reproducible
        </p>
      </div>
    </div>
  );
}
