/**
 * Constellation Map — layout engine (pure functions, no DOM).
 *
 * Coordinates are container pixels with the origin at the top-left. The
 * layout is deterministic for a given (data, size, seed) so the server and
 * the client compute the same thing.
 *
 *   1. Hubs on an ellipse around the root.
 *   2. Leaves fanned outward from each hub.
 *   3. Fit: the hub ring is pulled inward until every box fits (leaf fans
 *      are compressed only as a last resort).
 *   4. Collision: 30 passes of box repulsion (root/hubs are heavier).
 *   5. Bounds: every box is clamped inside the padded container.
 *   If overlaps remain, radii shrink by 5% and we retry (max 5 times).
 */

import type * as React from "react";

/* ------------------------------------------------------------------ */
/* Public data model                                                  */
/* ------------------------------------------------------------------ */

export type MapLeaf = {
  id: string;
  label: string;
  description?: string;
  href?: string;
  badge?: "new" | "beta" | "pro";
};

export type MapHub = {
  id: string;
  label: string;
  description?: string;
  href?: string;
  /** Manual placement in degrees (0 = right, clockwise). */
  angle?: number;
  leaves: MapLeaf[];
};

export type MapRoot = {
  label: string;
  icon?: React.ReactNode;
  href?: string;
  description?: string;
};

export type MapData = {
  root: MapRoot;
  hubs: MapHub[];
  /** Extra cross links between any two node ids. */
  links?: [string, string][];
};

/* ------------------------------------------------------------------ */
/* Internal graph                                                     */
/* ------------------------------------------------------------------ */

export type NodeKind = "root" | "hub" | "leaf";

export interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  /** Index of the hub this node belongs to (-1 for the root). */
  hub: number;
  /** Index among its siblings. */
  index: number;
  parent: string | null;
  data: MapRoot | MapHub | MapLeaf;
}

export interface GraphEdge {
  a: string;
  b: string;
  kind: "tree" | "cross";
  /** Hub index used to stagger the entrance (-1 for cross links). */
  hub: number;
}

export const ROOT_ID = "__root__";

export function buildGraph(data: MapData): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [{ id: ROOT_ID, kind: "root", label: data.root.label, hub: -1, index: 0, parent: null, data: data.root }];
  const edges: GraphEdge[] = [];
  data.hubs.forEach((hub, h) => {
    nodes.push({ id: hub.id, kind: "hub", label: hub.label, hub: h, index: h, parent: ROOT_ID, data: hub });
    edges.push({ a: ROOT_ID, b: hub.id, kind: "tree", hub: h });
    hub.leaves.forEach((leaf, l) => {
      nodes.push({ id: leaf.id, kind: "leaf", label: leaf.label, hub: h, index: l, parent: hub.id, data: leaf });
      edges.push({ a: hub.id, b: leaf.id, kind: "tree", hub: h });
    });
  });
  const ids = new Set(nodes.map((n) => n.id));
  for (const [a, b] of data.links ?? []) {
    if (ids.has(a) && ids.has(b) && a !== b) edges.push({ a, b, kind: "cross", hub: -1 });
  }
  return { nodes, edges };
}

/* ------------------------------------------------------------------ */
/* Seeded randomness                                                  */
/* ------------------------------------------------------------------ */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stable 32-bit hash of a string (FNV-1a). */
export function hashString(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ------------------------------------------------------------------ */
/* Layout                                                             */
/* ------------------------------------------------------------------ */

export interface Size {
  w: number;
  h: number;
  /** Corner radius of the chip (lines end exactly on the rounded border). */
  r?: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface LayoutOptions {
  width: number;
  height: number;
  padding: number;
  seed: number;
  /** Box sizes by node id. */
  sizes: Map<string, Size>;
  /** Min whitespace between label boxes. Should cover the breathing drift of two neighbours. Defaults to 10. */
  gap?: number;
}

const DEG = Math.PI / 180;
const START_ANGLE = -100;

/** Weight = how much a node resists being pushed (root never moves). */
const INV_MASS: Record<NodeKind, number> = { root: 0, hub: 0.25, leaf: 1 };

/** Distance from a box centre to its edge along the unit vector (ux, uy). */
const exitDistance = (s: Size, ux: number, uy: number) =>
  Math.min(s.w / 2 / (Math.abs(ux) || 1e-6), s.h / 2 / (Math.abs(uy) || 1e-6));

export function computeLayout(nodes: GraphNode[], { width: W, height: H, padding: P, seed, sizes, gap = 10 }: LayoutOptions): Map<string, Point> {
  const cx = W / 2;
  const cy = H / 2;
  const hubs = nodes.filter((n) => n.kind === "hub");
  // Hub → leaf spacing shrinks a little on smaller stages.
  const s = Math.min(1, Math.max(0.7, Math.min(W / 1200, H / 700)));
  const size = (id: string) => sizes.get(id) ?? { w: 80, h: 24 };

  let best: Map<string, Point> | null = null;
  let bestOverlap = Infinity;

  for (let attempt = 0; attempt <= 5; attempt++) {
    const f = Math.pow(0.95, attempt);
    const rand = mulberry32(seed);
    const hubPos = new Map<string, Point>();
    const offset = new Map<string, Point>(); // leaf offset from its hub

    // 1. Hubs on an ellipse (relative to the centre).
    const rx = 0.34 * W * f;
    const ry = 0.36 * H * f;
    hubs.forEach((hub, i) => {
      const manual = (hub.data as MapHub).angle;
      const a = (manual ?? START_ANGLE + (i * 360) / hubs.length) * DEG;
      hubPos.set(hub.id, { x: Math.cos(a) * rx, y: Math.sin(a) * ry });
    });

    // 2. Leaves fanned outward along root -> hub, at an edge-to-edge distance
    //    that alternates (near / far) for a staggered, organic look.
    for (const hub of hubs) {
      const hp = hubPos.get(hub.id)!;
      const hs = size(hub.id);
      const dir = Math.atan2(hp.y, hp.x);
      const leaves = nodes.filter((n) => n.parent === hub.id);
      const n = leaves.length;
      const spread = Math.min(25 + 12 * n, 80) * DEG;
      leaves.forEach((leaf, j) => {
        const t = n === 1 ? 0 : (j / (n - 1)) * 2 - 1;
        const a = dir + t * spread + (rand() * 2 - 1) * 8 * DEG;
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        const edge = ((j % 2 === 0 ? 58 : 92) + (rand() * 2 - 1) * 12) * s * f;
        const d = exitDistance(hs, ux, uy) + edge + exitDistance(size(leaf.id), ux, uy);
        offset.set(leaf.id, { x: ux * d, y: uy * d });
      });
    }

    // 3. Fit: pull the hub ring inward — each axis on its own, so a narrow
    //    stage still uses its full height — until every box fits. Only if
    //    that isn't enough are the leaf fans compressed too.
    const place = (kx: number, ky: number, kb: number) => {
      const pos = new Map<string, Point>();
      for (const node of nodes) {
        if (node.kind === "root") pos.set(node.id, { x: 0, y: 0 });
        else if (node.kind === "hub") {
          const h = hubPos.get(node.id)!;
          pos.set(node.id, { x: h.x * kx, y: h.y * ky });
        } else {
          const h = hubPos.get(node.parent!)!;
          const o = offset.get(node.id)!;
          pos.set(node.id, { x: h.x * kx + o.x * kb, y: h.y * ky + o.y * kb });
        }
      }
      return pos;
    };
    const fitsX = (pos: Map<string, Point>) => nodes.every((nd) => Math.abs(pos.get(nd.id)!.x) + size(nd.id).w / 2 <= cx - P);
    const fitsY = (pos: Map<string, Point>) => nodes.every((nd) => Math.abs(pos.get(nd.id)!.y) + size(nd.id).h / 2 <= cy - P);
    let kx = 1;
    let ky = 1;
    let kb = 1;
    let pos = place(kx, ky, kb);
    while (!fitsX(pos) && kx > 0.4) pos = place((kx -= 0.025), ky, kb);
    while (!fitsY(pos) && ky > 0.4) pos = place(kx, (ky -= 0.025), kb);
    while (!(fitsX(pos) && fitsY(pos)) && kb > 0.4) pos = place(kx, ky, (kb -= 0.03));
    for (const p of pos.values()) {
      p.x += cx;
      p.y += cy;
    }

    // 4 + 5. Collision passes, clamping to bounds after each.
    const overlap = relaxPositions(
      nodes.map((nd) => nd.kind),
      nodes.map((nd) => pos.get(nd.id)!),
      nodes.map((nd) => size(nd.id)),
      { W, H, P, gap, iterations: 30 }
    );
    if (overlap < bestOverlap) {
      best = pos;
      bestOverlap = overlap;
    }
    if (overlap < 0.5) break;
  }
  return best!;
}

/**
 * Box repulsion + bounds, in place. Returns the total remaining overlap (px).
 * `fixed` nodes never move (used after a drag, so the dropped node stays put
 * and everything else makes room around it).
 */
export function relaxPositions(
  kinds: NodeKind[],
  ps: Point[],
  ss: Size[],
  { W, H, P, gap, iterations = 30, fixed }: { W: number; H: number; P: number; gap: number; iterations?: number; fixed?: Set<number> }
) {
  const n = ps.length;
  // With pinned nodes around, the root may move a little too (otherwise a node dropped on it could never be resolved).
  const inv = kinds.map((k, i) => (fixed?.has(i) ? 0 : k === "root" && fixed ? 0.15 : INV_MASS[k]));
  let total = 0;

  for (let it = 0; it < iterations; it++) {
    total = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = ps[i];
        const b = ps[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const ox = (ss[i].w + ss[j].w) / 2 + gap - Math.abs(dx);
        const oy = (ss[i].h + ss[j].h) / 2 + gap - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        const depth = Math.min(ox, oy);
        total += depth;
        let len = Math.hypot(dx, dy);
        if (len < 0.01) {
          dx = 1;
          dy = 0.3;
          len = Math.hypot(dx, dy);
        }
        // Push along the centre-to-centre vector, biased toward the shallow axis.
        const ux = dx / len + (ox < oy ? Math.sign(dx || 1) * 0.5 : 0);
        const uy = dy / len + (oy <= ox ? Math.sign(dy || 1) * 0.5 : 0);
        const ul = Math.hypot(ux, uy);
        if (inv[i] + inv[j] === 0) continue;
        const wsum = inv[i] + inv[j];
        const push = (depth * 0.6) / ul;
        a.x -= ux * push * (inv[i] / wsum);
        a.y -= uy * push * (inv[i] / wsum);
        b.x += ux * push * (inv[j] / wsum);
        b.y += uy * push * (inv[j] / wsum);
      }
    }
    for (let i = 0; i < n; i++) clampBox(ps[i], ss[i], W, H, P);
  }
  return total;
}

/** Keep a box (centred at p) fully inside the padded container. */
export function clampBox(p: Point, s: Size, W: number, H: number, P: number) {
  const minX = P + s.w / 2;
  const maxX = W - P - s.w / 2;
  const minY = P + s.h / 2;
  const maxY = H - P - s.h / 2;
  p.x = minX > maxX ? W / 2 : Math.min(maxX, Math.max(minX, p.x));
  p.y = minY > maxY ? H / 2 : Math.min(maxY, Math.max(minY, p.y));
}

/**
 * Distance from the centre of a rounded rectangle to its border along the
 * unit vector (ux, uy). The shape is a w×h box whose corners are circles of
 * radius r (a pill when r = h/2).
 */
export function exitRounded(s: Size, ux: number, uy: number) {
  const r = Math.max(0, Math.min(s.r ?? 0, s.w / 2, s.h / 2));
  const a = s.w / 2 - r; // half-length of the straight top/bottom edges
  const b = s.h / 2 - r; // half-length of the straight left/right edges
  const ax = Math.abs(ux);
  const ay = Math.abs(uy);
  if (ax > 1e-9) {
    const t = s.w / 2 / ax; // hits a vertical side…
    if (t * ay <= b + 1e-6) return t; // …within its straight part
  }
  if (ay > 1e-9) {
    const t = s.h / 2 / ay; // hits a horizontal side…
    if (t * ax <= a + 1e-6) return t;
  }
  // Otherwise it exits through the corner circle centred at (a, b).
  const cu = a * ax + b * ay;
  return cu + Math.sqrt(Math.max(0, cu * cu - (a * a + b * b) + r * r));
}

/**
 * Trim a centre-to-centre segment so it starts and ends exactly on the two
 * chips' rounded borders (`gap` > 0 leaves space, < 0 tucks it under).
 * Returns null when the chips are too close for a visible line.
 */
export function trimSegment(a: Point, sa: Size, b: Point, sb: Size, gap = 0): [number, number, number, number] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return null;
  const ux = dx / len;
  const uy = dy / len;
  const ta = exitRounded(sa, ux, uy) + gap;
  const tb = exitRounded(sb, ux, uy) + gap;
  if (ta + tb >= len - 6) return null; // hide stubs shorter than ~6px
  return [a.x + ux * ta, a.y + uy * ta, b.x - ux * tb, b.y - uy * tb];
}

/* ------------------------------------------------------------------ */
/* Size estimates (SSR / before measuring)                            */
/* ------------------------------------------------------------------ */

export function estimateSize(node: GraphNode): Size {
  const chars = node.label.length;
  if (node.kind === "root") return { w: 72 + chars * 17, h: 54, r: 16 };
  if (node.kind === "hub") return { w: 30 + chars * 8.5, h: 34, r: 17 };
  const badge = (node.data as MapLeaf).badge ? 42 : 0;
  return { w: 22 + chars * 7.3 + badge, h: 28, r: 14 };
}

/** Corner radius of each chip kind (must match the rounded-* classes). */
export const CHIP_RADIUS = (kind: NodeKind, h: number) => (kind === "root" ? 16 : h / 2);
