"use client";

import * as React from "react";
import { MediaSphere, type SphereItem } from "./media-sphere";
import { photoItems } from "./demo-data";

/**
 * Compact demo: 400px high, three tight rings, `lockScroll` so the page never
 * scrolls while dragging, `renderItem` for captioned cards and `onItemClick`.
 */
export default function MediaSphereCompactDemo() {
  const [selected, setSelected] = React.useState<SphereItem | null>(null);

  return (
    <div className="flex w-full flex-col items-center gap-3">
      <MediaSphere
        items={photoItems}
        lockScroll
        rings={[-11, 0, 11]}
        cardWidth="clamp(120px, 20cqw, 240px)"
        aria-label="Photo picker"
        onItemClick={(item) => setSelected(item)}
        className="h-[400px] rounded-xl"
        renderItem={(item) => (
          <>
            <img src={item.src} alt={item.alt} loading="lazy" decoding="async" draggable={false} className="pointer-events-none h-full w-full object-cover" />
            <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/55 to-transparent px-2.5 pb-1.5 pt-5 text-[11px] font-medium text-white/90">
              {item.alt}
            </span>
          </>
        )}
      />
      <p aria-live="polite" className="h-5 text-[13px] text-neutral-500 dark:text-neutral-400">
        {selected ? (
          <>
            Selected: <span className="font-medium text-neutral-900 dark:text-neutral-100">{selected.alt}</span>
          </>
        ) : (
          "Click a card to select it — it turns to the centre."
        )}
      </p>
    </div>
  );
}
