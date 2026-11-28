"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import type { MapHub, MapLeaf } from "./layout";

type Side = "right" | "left" | "bottom" | "top";

export interface MapPopoverProps {
  node: MapHub | MapLeaf;
  /** The positioned wrapper of the node; the card is placed relative to it. */
  anchor: HTMLElement;
  /** The card also stays inside this element (the map), so overflow-hidden parents never clip it. */
  bounds?: HTMLElement | null;
  /** Unit vector from the root to the node — the card prefers the side facing away from the root. */
  away: { x: number; y: number };
  renderPopover?: (node: MapHub | MapLeaf) => React.ReactNode;
  onPointerEnter?: () => void;
  onPointerLeave?: () => void;
  onLinkClick?: () => void;
}

const GAP = 10;
const MARGIN = 8;

function sidesFor(away: { x: number; y: number }): Side[] {
  const h: Side = away.x >= 0 ? "right" : "left";
  const hOpp: Side = h === "right" ? "left" : "right";
  const v: Side = away.y >= 0 ? "bottom" : "top";
  const vOpp: Side = v === "bottom" ? "top" : "bottom";
  return Math.abs(away.y) > Math.abs(away.x) * 1.4 ? [v, h, hOpp, vOpp] : [h, v, vOpp, hOpp];
}

/**
 * Small card next to a node. Non-modal (`role="dialog"`), labelled by its
 * title. Placement prefers the side away from the root, flips to stay inside
 * the viewport and is finally clamped to it.
 */
export function MapPopover({ node, anchor, bounds, away, renderPopover, onPointerEnter, onPointerLeave, onLinkClick }: MapPopoverProps) {
  const ref = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  const [pos, setPos] = React.useState<{ left: number; top: number; side: Side } | null>(null);

  React.useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const ar = anchor.getBoundingClientRect();
    // The anchor may be scaled (mobileFallback="scale"): work in local px.
    const scale = anchor.offsetWidth ? ar.width / anchor.offsetWidth : 1;
    const aw = anchor.offsetWidth;
    const ah = anchor.offsetHeight;
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    // Allowed area = viewport intersected with the map bounds.
    const br = bounds?.getBoundingClientRect();
    const L = Math.max(0, br?.left ?? 0) + MARGIN;
    const T = Math.max(0, br?.top ?? 0) + MARGIN;
    const R = Math.min(window.innerWidth, br?.right ?? Infinity) - MARGIN;
    const B = Math.min(window.innerHeight, br?.bottom ?? Infinity) - MARGIN;

    const place = (side: Side) => {
      switch (side) {
        case "right":
          return { left: aw + GAP, top: ah / 2 - ch / 2 };
        case "left":
          return { left: -GAP - cw, top: ah / 2 - ch / 2 };
        case "bottom":
          return { left: aw / 2 - cw / 2, top: ah + GAP };
        case "top":
          return { left: aw / 2 - cw / 2, top: -GAP - ch };
      }
    };
    const fits = (p: { left: number; top: number }) => {
      const x = ar.left + p.left * scale;
      const y = ar.top + p.top * scale;
      return x >= L && y >= T && x + cw * scale <= R && y + ch * scale <= B;
    };

    const order = sidesFor(away);
    let side = order.find((s) => fits(place(s))) ?? order[0];
    const p = place(side);
    // Clamp into the allowed area along both axes.
    const minLeft = (L - ar.left) / scale;
    const maxLeft = (R - ar.left) / scale - cw;
    const minTop = (T - ar.top) / scale;
    const maxTop = (B - ar.top) / scale - ch;
    p.left = Math.min(Math.max(p.left, minLeft), Math.max(minLeft, maxLeft));
    p.top = Math.min(Math.max(p.top, minTop), Math.max(minTop, maxTop));
    if (!order.includes(side)) side = order[0];
    setPos({ ...p, side });
  }, [anchor, bounds, away, node]);

  const href = node.href;
  const badge = "badge" in node ? node.badge : undefined;

  return (
    <div
      ref={ref}
      role="dialog"
      aria-labelledby={titleId}
      data-side={pos?.side}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={cn(
        "absolute z-50 w-[240px] cursor-auto select-text rounded-[14px] border p-[18px] text-left",
        "border-[color:var(--cm-card-border)] bg-[color:var(--cm-card)] shadow-[0_10px_30px_rgba(0,0,0,0.06)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.4)]",
        // Invisible margin around the card bridges the gap from the node (hover intent).
        "before:absolute before:-inset-3 before:-z-10 before:content-['']",
        "transition-[opacity,translate] duration-200 ease-out starting:opacity-0",
        "data-[side=right]:starting:-translate-x-1 data-[side=left]:starting:translate-x-1 data-[side=bottom]:starting:-translate-y-1 data-[side=top]:starting:translate-y-1",
        "motion-reduce:transition-none",
        !pos && "invisible"
      )}
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0 }}
    >
      {renderPopover ? (
        <div id={titleId}>{renderPopover(node)}</div>
      ) : (
        <>
          <p id={titleId} className="flex items-center gap-2 font-sans text-[14px] font-medium leading-snug text-[color:var(--cm-ink)]">
            {node.label}
            {badge && <Badge badge={badge} />}
          </p>
          {node.description && <p className="mt-1.5 font-sans text-[14px] leading-[1.5] text-[color:var(--cm-muted)]">{node.description}</p>}
          {href && (
            <a
              href={href}
              onClick={onLinkClick}
              className={cn(
                "group/lm mt-4 inline-flex h-8 items-center gap-1.5 rounded-full border px-3.5 font-sans text-[13px] font-medium",
                "border-[color:var(--cm-card-border)] text-[color:var(--cm-ink)] transition-colors hover:border-[color:var(--cm-line-active)]",
                "outline-none focus-visible:[outline:2px_solid_var(--cm-accent)] focus-visible:[outline-offset:2px]"
              )}
            >
              Learn more
              <span aria-hidden className="transition-transform duration-200 group-hover/lm:translate-x-0.5 motion-reduce:transition-none">
                →
              </span>
            </a>
          )}
        </>
      )}
    </div>
  );
}

export function Badge({ badge }: { badge: NonNullable<MapLeaf["badge"]> }) {
  return (
    <span
      className={cn(
        "inline-flex h-[17px] items-center rounded-full border px-1.5 font-mono text-[9.5px] font-medium uppercase leading-none tracking-wider",
        badge === "new"
          ? "border-[color:var(--cm-accent)] text-[color:var(--cm-accent)]"
          : "border-[color:var(--cm-card-border)] text-[color:var(--cm-muted)]"
      )}
    >
      {badge}
    </span>
  );
}
