"use client";

import { ConstellationMap } from "./constellation-map";
import { localhostuiBrandedMap } from "./brand";

/** Dark demo: forced dark theme via a `dark` wrapper, with parallax and a different seed. Dragging works here too. */
export default function ConstellationMapDarkDemo() {
  return (
    <div className="dark w-full rounded-xl bg-[#0E0E0D] px-2 sm:px-4">
      <ConstellationMap data={localhostuiBrandedMap} parallax breatheIntensity={1.2} seed={11} />
    </div>
  );
}
