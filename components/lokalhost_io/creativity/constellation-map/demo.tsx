"use client";

import { ConstellationMap } from "./constellation-map";
import { localhostuiBrandedMap } from "./brand";

/** Light demo: the localhostui ecosystem. Drag any node — even the centre — and it stays where you drop it. */
export default function ConstellationMapDemo() {
  return (
    <div className="w-full rounded-xl bg-[#FAF9F6] px-2 dark:bg-[#0E0E0D] sm:px-4">
      <ConstellationMap data={localhostuiBrandedMap} />
    </div>
  );
}
