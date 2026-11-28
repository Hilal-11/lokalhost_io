import type { MapData } from "./layout";
import { localhostuiMap } from "./demo-data";

/* Demo only: the localhostui app icon (app/icon.svg, served at /icon.svg) as the root mark. */

export function LocalhostuiIcon() {
  return (
    <img src="/icon.svg" alt="" width={36} height={34} draggable={false} className="pointer-events-none size-full object-contain" />
  );
}

export const localhostuiBrandedMap: MapData = {
  ...localhostuiMap,
  root: { ...localhostuiMap.root, icon: <LocalhostuiIcon /> },
};
