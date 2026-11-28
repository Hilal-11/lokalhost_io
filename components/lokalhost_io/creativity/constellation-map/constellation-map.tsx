"use client";

/**
 * ConstellationMap — a calm, "breathing" radial network map.
 *
 * One root in the centre, hubs on an ellipse around it, leaves fanned out
 * from each hub, thin straight lines between them. Every node drifts slowly
 * around its home position and the lines follow live.
 *
 * Rendering: one <svg> for the lines + absolutely positioned HTML buttons /
 * links for the labels (crisp text, real focus, real a11y).
 * Animation: one requestAnimationFrame loop writing straight to the DOM —
 * no React state changes per frame, no d3, no physics library.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import {
  CHIP_RADIUS,
  ROOT_ID,
  buildGraph,
  clampBox,
  computeLayout,
  estimateSize,
  relaxPositions,
  trimSegment,
  type GraphNode,
  type MapData,
  type MapHub,
  type MapLeaf,
  type Point,
  type Size,
} from "./layout";
import { AMPLITUDE, breathFor, breathOffset, easeOutCubic, globalScale, stepSpring, type Breath, type Spring } from "./motion";
import { Badge, MapPopover } from "./popover";
import { TreeFallback } from "./tree-fallback";

export type { MapData, MapHub, MapLeaf, MapRoot } from "./layout";

export interface ConstellationMapProps {
  data: MapData;
  className?: string;
  /** Height of the map. Defaults to "clamp(520px, 70vh, 820px)". */
  height?: number | string;
  /** Min distance between labels and the container edge, in px. Defaults to 48. */
  padding?: number;
  /** Colour of the default root icon, "new" badges and focus rings. Defaults to the ink colour (monochrome). */
  accentColor?: string;
  /** Slow organic drift. Defaults to true. */
  breathe?: boolean;
  /** Multiplies the drift amplitudes (root 2px, hubs 5px, leaves 8px). Defaults to 1. */
  breatheIntensity?: number;
  /** Shift the whole map up to 6px away from the cursor. Defaults to false. */
  parallax?: boolean;
  /** Drag nodes around. Dragging a hub brings its leaves along. Defaults to true. */
  draggable?: boolean;
  /** "stay": a dropped node keeps its new position and the rest makes room. "spring": it springs back home. Defaults to "stay". */
  dragMode?: "stay" | "spring";
  /** Draw `data.links`. Defaults to true. */
  showCrossLinks?: boolean;
  /** Seed for the layout jitter and the drift. Defaults to 7. */
  seed?: number;
  /** Below 600px: a vertical tree ("tree"), the radial map scaled down ("scale"), or nothing special ("none"). Defaults to "tree". */
  mobileFallback?: "tree" | "scale" | "none";
  renderPopover?: (node: MapHub | MapLeaf) => React.ReactNode;
  onNodeClick?: (node: MapHub | MapLeaf) => void;
  /** Accessible name of the map. Defaults to "<root label> map". */
  "aria-label"?: string;
}

/* ------------------------------------------------------------------ */
/* Constants                                                          */
/* ------------------------------------------------------------------ */

/** Canvas used for the server-rendered static layout (positions are emitted as %). */
const SSR_W = 1200;
const SSR_H = 675;
const OPEN_DELAY = 120;
const CLOSE_DELAY = 200;
const TWEEN_MS = 400;
const RESIZE_DEBOUNCE = 100;
const FRAME_MS = 1000 / 60;
const SCALE_MIN_W = 760; // virtual width for mobileFallback="scale"
/** Lines tuck 0.5px under the chip border so they read as attached. */
const LINE_GAP = -0.5;

const ring = "outline-none focus-visible:[outline:2px_solid_var(--cm-accent)] focus-visible:[outline-offset:3px]";

const THEME = cn(
  "[--cm-accent:var(--cm-ink)]",
  "[--cm-ink:#141413] [--cm-muted:#5E5D59] [--cm-line:#D9D6CE] [--cm-line-active:#A8A59C] [--cm-card:#FFFFFF] [--cm-card-border:#EEECE6]",
  "dark:[--cm-ink:#ECEAE4] dark:[--cm-muted:#9C9A92] dark:[--cm-line:#2A2925] dark:[--cm-line-active:#5C5A53] dark:[--cm-card:#1A1A18] dark:[--cm-card-border:#2A2925]"
);

const pct = (v: number, of: number) => `${Math.round((v / of) * 100000) / 1000}%`;

interface RNode {
  hold: number; // 1 = drifting, 0 = held still (hovered + neighbours)
  breath: Breath;
  spring: Spring;
  springing: boolean;
  tx: number; // last written position
  ty: number;
}

/* ------------------------------------------------------------------ */
/* Component                                                          */
/* ------------------------------------------------------------------ */

export function ConstellationMap({
  data,
  className,
  height = "clamp(520px, 70vh, 820px)",
  padding = 48,
  accentColor,
  breathe = true,
  breatheIntensity = 1,
  parallax = false,
  draggable = true,
  dragMode = "stay",
  showCrossLinks = true,
  seed = 7,
  mobileFallback = "tree",
  renderPopover,
  onNodeClick,
  "aria-label": ariaLabel,
}: ConstellationMapProps) {
  /* ---------------- Graph (stable across renders with equal data) ---------------- */

  const dataKey = React.useMemo(() => JSON.stringify(data, (k, v) => (k === "icon" ? undefined : v)), [data]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const graph = React.useMemo(() => buildGraph(data), [dataKey]);
  const edges = React.useMemo(() => (showCrossLinks ? graph.edges : graph.edges.filter((e) => e.kind === "tree")), [graph, showCrossLinks]);
  const indexOf = React.useMemo(() => new Map(graph.nodes.map((n, i) => [n.id, i])), [graph]);
  const neighbours = React.useMemo(() => {
    const m = new Map<string, Set<string>>(graph.nodes.map((n) => [n.id, new Set<string>()]));
    for (const e of graph.edges) {
      m.get(e.a)?.add(e.b);
      m.get(e.b)?.add(e.a);
    }
    return m;
  }, [graph]);

  // Static layout for the server render / first paint, from estimated label sizes.
  const staticLayout = React.useMemo(() => {
    const sizes = new Map(graph.nodes.map((n) => [n.id, estimateSize(n)]));
    const gap = 8 + (breathe ? 2 * AMPLITUDE.leaf * breatheIntensity : 0);
    const pts = computeLayout(graph.nodes, { width: SSR_W, height: SSR_H, padding, seed, sizes, gap });
    return { pts, sizes };
  }, [graph, padding, seed, breathe, breatheIntensity]);

  /* ---------------- Refs ---------------- */

  const mapRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const nodeEls = React.useRef<(HTMLDivElement | null)[]>([]);
  const innerEls = React.useRef<(HTMLElement | null)[]>([]);
  const lineEls = React.useRef<(SVGLineElement | null)[]>([]);

  const cfg = React.useRef({ padding, breathe, breatheIntensity, parallax, draggable, dragMode, seed, mobileFallback, onNodeClick });
  React.useEffect(() => {
    cfg.current = { padding, breathe, breatheIntensity, parallax, draggable, dragMode, seed, mobileFallback, onNodeClick };
  });

  const rt = React.useRef({
    W: 0,
    H: 0,
    scale: 1,
    sizes: [] as Size[],
    home: null as Point[] | null,
    from: null as Point[] | null,
    tweenStart: 0,
    cur: [] as Point[],
    nodes: [] as RNode[],
    positioned: false,
    entered: false,
    inView: false,
    active: false,
    reduced: false,
    last: 0,
    held: new Set<string>(),
    par: { x: 0, y: 0, tx: 0, ty: 0 },
    drag: null as null | {
      i: number;
      pointerId: number;
      sx: number;
      sy: number;
      ox: number;
      oy: number;
      x: number;
      y: number;
      moved: boolean;
      /** Leaves that travel with a dragged hub. */
      children: Set<number>;
    },
    /** Positions people dropped nodes at, as fractions of the stage — survive re-layouts. */
    userPos: new Map<string, { fx: number; fy: number }>(),
    pointerType: "",
    suppressClick: false,
    pinned: false,
  });

  const api = React.useRef<{
    kick: () => void;
    relayout: (animate: boolean) => void;
    dragStart: (i: number, e: React.PointerEvent) => void;
  } | null>(null);
  const timers = React.useRef({ open: 0, close: 0 });
  /** React-side callbacks the (long-lived) drag code needs. */
  const cbs = React.useRef({ dragBegin: (_i: number) => {} });

  const [pop, setPop] = React.useState<{ id: string; away: { x: number; y: number } } | null>(null);

  /* ---------------- Highlight (direct DOM writes) ---------------- */

  const highlight = React.useCallback(
    (id: string | null) => {
      let on: Set<string> | null = null;
      if (id) {
        const node = graph.nodes[indexOf.get(id) ?? -1];
        on = new Set([ROOT_ID, id]);
        if (node?.kind === "root") graph.nodes.forEach((n) => n.kind === "hub" && on!.add(n.id));
        if (node?.kind === "hub") graph.nodes.forEach((n) => n.parent === id && on!.add(n.id));
        if (node?.kind === "leaf" && node.parent) on.add(node.parent);
      }
      graph.nodes.forEach((n, i) => {
        const el = nodeEls.current[i];
        if (el) el.style.opacity = !on || on.has(n.id) ? "" : "0.35";
      });
      edges.forEach((e, j) => {
        const l = lineEls.current[j];
        if (!l) return;
        const active = !!on && on.has(e.a) && on.has(e.b) && e.kind === "tree";
        l.style.opacity = !on || active ? "" : "0.35";
        l.style.stroke = active ? "var(--cm-line-active)" : "";
      });
    },
    [graph, edges, indexOf]
  );

  const setHover = React.useCallback(
    (id: string | null) => {
      const s = rt.current;
      s.held = id ? new Set([id, ...(neighbours.get(id) ?? [])]) : new Set();
      highlight(id);
      api.current?.kick();
    },
    [highlight, neighbours]
  );

  const awayFrom = (i: number) => {
    const s = rt.current;
    const p = s.cur[i];
    const r = s.cur[0];
    if (!p || !r) return { x: 1, y: 0 };
    const dx = p.x - r.x;
    const dy = p.y - r.y;
    const len = Math.hypot(dx, dy) || 1;
    return { x: dx / len, y: dy / len };
  };

  const hasPopover = (n: GraphNode) => n.kind !== "root" && (!!renderPopover || !!(n.data as MapLeaf).description || !!n.data.href);

  const openPop = (i: number) => {
    const n = graph.nodes[i];
    if (!hasPopover(n)) return;
    setPop({ id: n.id, away: awayFrom(i) });
  };

  const closeAll = () => {
    window.clearTimeout(timers.current.open);
    window.clearTimeout(timers.current.close);
    rt.current.pinned = false;
    setPop(null);
    setHover(null);
  };

  /* ---------------- Loop, layout, observers ---------------- */

  React.useEffect(() => {
    const map = mapRef.current;
    const stage = stageRef.current;
    if (!map || !stage) return;
    const s = rt.current;
    const N = graph.nodes.length;
    let raf = 0;
    let resizeTimer = 0;
    let enterTimer = 0;
    let alive = true;

    s.nodes = graph.nodes.map((n) => ({
      hold: 1,
      breath: breathFor(n.id, n.kind, cfg.current.seed),
      spring: { x: 0, y: 0, vx: 0, vy: 0 },
      springing: false,
      tx: NaN,
      ty: NaN,
    }));
    s.cur = graph.nodes.map(() => ({ x: 0, y: 0 }));
    s.home = null;
    s.from = null;
    s.positioned = false;
    s.entered = false;
    s.userPos = new Map();
    map.dataset.entered = "false";
    const kinds = graph.nodes.map((n) => n.kind);
    const layoutGap = () => 8 + (cfg.current.breathe ? 2 * AMPLITUDE.leaf * cfg.current.breatheIntensity : 0);

    const homeAt = (i: number, e: number) => {
      const h = s.home![i];
      const f = s.from?.[i];
      return f ? { x: f.x + (h.x - f.x) * e, y: f.y + (h.y - f.y) * e } : h;
    };

    /** Writes positions + lines. Returns true while something is still moving. */
    const render = (now: number, force: boolean) => {
      if (!s.home) return false;
      const c = cfg.current;
      const k = Math.min(3, Math.max(0.25, (now - s.last) / FRAME_MS || 1));
      s.last = now;
      const t = now / 1000;
      let busy = false;

      let e = 1;
      if (s.from) {
        const p = (now - s.tweenStart) / TWEEN_MS;
        if (p >= 1) s.from = null;
        else {
          e = easeOutCubic(Math.max(0, p));
          busy = true;
        }
      }

      const breatheOn = c.breathe && !s.reduced && s.entered;
      if (breatheOn) busy = true;
      const g = breatheOn ? globalScale(t) : 1;

      // Parallax eases toward its target.
      const par = s.par;
      if (!c.parallax || s.reduced) par.tx = par.ty = 0;
      par.x += (par.tx - par.x) * Math.min(1, 0.06 * k);
      par.y += (par.ty - par.y) * Math.min(1, 0.06 * k);
      if (Math.abs(par.tx - par.x) > 0.05 || Math.abs(par.ty - par.y) > 0.05) busy = true;

      const r = homeAt(0, e);
      for (let i = 0; i < N; i++) {
        const n = s.nodes[i];
        const id = graph.nodes[i].id;
        // Hovered node + neighbours ease to a standstill (lerp 0.08).
        const target = s.held.has(id) ? 0 : 1;
        n.hold += (target - n.hold) * Math.min(1, 0.08 * k);
        if (Math.abs(target - n.hold) > 0.005) busy = true;
        if (n.springing) {
          n.springing = stepSpring(n.spring, 0.08, 0.82, Math.round(k) || 1);
          busy = busy || n.springing;
        }

        const p = s.cur[i];
        const d = s.drag?.moved ? s.drag : null;
        if (d && d.i === i) {
          p.x = d.x;
          p.y = d.y;
          busy = true;
        } else {
          const h = homeAt(i, e);
          const [bx, by] = breatheOn ? breathOffset(n.breath, t, c.breatheIntensity) : [0, 0];
          // Global breath scales the graph about the root.
          p.x = r.x + (h.x - r.x) * g + bx * n.hold + n.spring.x + par.x;
          p.y = r.y + (h.y - r.y) * g + by * n.hold + n.spring.y + par.y;
          // Leaves of a dragged hub travel with it.
          if (d && d.children.has(i)) {
            p.x += d.x - d.ox;
            p.y += d.y - d.oy;
          }
        }
        // Hard bounds: no label ever leaves the padded container.
        clampBox(p, s.sizes[i], s.W, s.H, c.padding);

        if (force || Math.abs(p.x - n.tx) > 0.01 || Math.abs(p.y - n.ty) > 0.01) {
          n.tx = p.x;
          n.ty = p.y;
          const el = nodeEls.current[i];
          // Sub-pixel translate3d on a will-change layer = smooth glide (no 1px stepping).
          if (el) el.style.transform = `translate3d(${p.x.toFixed(3)}px, ${p.y.toFixed(3)}px, 0) translate(-50%, -50%)`;
        }
      }

      // Lines are recomputed from the live positions, trimmed to stop short of each label.
      for (let j = 0; j < edges.length; j++) {
        const l = lineEls.current[j];
        if (!l) continue;
        const ia = indexOf.get(edges[j].a)!;
        const ib = indexOf.get(edges[j].b)!;
        const seg = trimSegment(s.cur[ia], s.sizes[ia], s.cur[ib], s.sizes[ib], LINE_GAP);
        if (!seg) {
          l.style.visibility = "hidden";
          continue;
        }
        l.style.visibility = "";
        l.setAttribute("x1", seg[0].toFixed(3));
        l.setAttribute("y1", seg[1].toFixed(3));
        l.setAttribute("x2", seg[2].toFixed(3));
        l.setAttribute("y2", seg[3].toFixed(3));
      }
      return busy;
    };

    const loop = (now: number) => {
      raf = 0;
      const busy = render(now, false);
      if (busy && s.active) raf = requestAnimationFrame(loop);
    };
    const kick = () => {
      if (raf || !s.active || !s.home) return;
      s.last = performance.now();
      raf = requestAnimationFrame(loop);
    };

    const setActive = () => {
      const next = s.inView && document.visibilityState !== "hidden";
      if (next === s.active) return;
      s.active = next;
      if (next) kick();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    /* ---- Entrance: root → lines draw outward → hubs → leaves ---- */
    const enter = () => {
      if (s.entered || !s.home) return;
      s.entered = true;
      const reduced = s.reduced;
      let leafCount = 0;
      graph.nodes.forEach((n, i) => {
        const el = innerEls.current[i];
        if (!el) return;
        const delay = n.kind === "root" ? 0 : n.kind === "hub" ? 250 + n.hub * 80 : 550 + leafCount++ * 30;
        el.style.transitionDelay = reduced ? "0ms" : `${delay}ms`;
      });
      edges.forEach((e, j) => {
        const l = lineEls.current[j];
        if (!l) return;
        if (reduced) {
          l.style.transition = "none";
        } else {
          const delay = e.kind === "cross" ? 900 : e.a === ROOT_ID ? 150 + e.hub * 80 : 420 + e.hub * 80;
          l.style.transition = `stroke-dashoffset 700ms cubic-bezier(.2,.7,.2,1) ${delay}ms, stroke 200ms ease, opacity 200ms ease`;
        }
      });
      requestAnimationFrame(() => {
        map.dataset.entered = "true";
        lineEls.current.forEach((l) => l && (l.style.strokeDashoffset = "0"));
      });
      // Afterwards, hover transitions must not inherit the entrance delays.
      enterTimer = window.setTimeout(() => {
        innerEls.current.forEach((el) => el && (el.style.transitionDelay = ""));
        lineEls.current.forEach((l) => l && (l.style.transition = "stroke 200ms ease, opacity 200ms ease"));
      }, reduced ? 250 : 600 + leafCount * 30 + 600);
      kick();
    };

    /* ---- Layout ---- */
    const relayout = (animate: boolean) => {
      const W0 = map.clientWidth;
      const H0 = map.clientHeight;
      if (!W0 || !H0) return; // hidden (tree fallback)
      const c = cfg.current;
      let W = W0;
      let H = H0;
      let scale = 1;
      if (c.mobileFallback === "scale" && W0 < SCALE_MIN_W) {
        scale = W0 / SCALE_MIN_W;
        W = SCALE_MIN_W;
        H = H0 / scale;
      }
      stage.style.width = scale === 1 ? "" : `${W}px`;
      stage.style.height = scale === 1 ? "" : `${H}px`;
      stage.style.transform = scale === 1 ? "" : `scale(${scale})`;

      // Label sizes are measured here only — never inside the loop.
      s.sizes = graph.nodes.map((n, i) => {
        const el = innerEls.current[i];
        if (!el || !el.offsetWidth) return estimateSize(n);
        return { w: el.offsetWidth, h: el.offsetHeight, r: CHIP_RADIUS(n.kind, el.offsetHeight) };
      });
      const sizes = new Map(graph.nodes.map((n, i) => [n.id, s.sizes[i]]));
      // The gap covers two neighbours drifting toward each other, so breathing never causes overlap.
      const gap = layoutGap();
      const pts = computeLayout(graph.nodes, { width: W, height: H, padding: c.padding, seed: c.seed, sizes, gap });
      const next = graph.nodes.map((n) => pts.get(n.id)!);
      // Re-apply positions people dropped nodes at, and let the rest make room.
      if (s.userPos.size) {
        graph.nodes.forEach((n, i) => {
          const u = s.userPos.get(n.id);
          if (!u) return;
          next[i] = { x: u.fx * W, y: u.fy * H };
          clampBox(next[i], s.sizes[i], W, H, c.padding);
        });
        // Nothing pinned here, so the new size can always be resolved without overlaps.
        relaxPositions(kinds, next, s.sizes, { W, H, P: c.padding, gap, fixed: new Set() });
      }

      if (animate && s.home && !s.reduced) {
        const now = performance.now();
        const p = s.from ? easeOutCubic(Math.min(1, (now - s.tweenStart) / TWEEN_MS)) : 1;
        s.from = graph.nodes.map((_, i) => homeAt(i, p));
        s.tweenStart = now;
      } else s.from = null;
      s.home = next;
      s.W = W;
      s.H = H;
      s.scale = scale;

      if (!s.positioned) {
        // Switch from the static %-based SSR layout to live px transforms.
        nodeEls.current.forEach((el) => {
          if (!el) return;
          el.style.left = "0px";
          el.style.top = "0px";
        });
        s.positioned = true;
      }
      s.last = performance.now();
      render(s.last, true);
      if (s.inView) enter();
      kick();
    };


    /* ---- Pointer: parallax + drag ---- */
    const onMapMove = (e: PointerEvent) => {
      if (!cfg.current.parallax || e.pointerType !== "mouse") return;
      const r = map.getBoundingClientRect();
      s.par.tx = -((e.clientX - r.left) / r.width - 0.5) * 2 * 6;
      s.par.ty = -((e.clientY - r.top) / r.height - 0.5) * 2 * 6;
      kick();
    };
    const onMapLeave = () => {
      s.par.tx = s.par.ty = 0;
      kick();
    };
    const onWinMove = (e: PointerEvent) => {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      const dx = (e.clientX - d.sx) / s.scale;
      const dy = (e.clientY - d.sy) / s.scale;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      if (!d.moved) {
        d.moved = true;
        nodeEls.current[d.i]?.setAttribute("data-dragging", "true");
        cbs.current.dragBegin(d.i);
      }
      d.x = d.ox + dx;
      d.y = d.oy + dy;
      kick();
    };
    const onWinUp = (e: PointerEvent) => {
      const d = s.drag;
      if (!d || e.pointerId !== d.pointerId) return;
      s.drag = null;
      nodeEls.current[d.i]?.removeAttribute("data-dragging");
      if (d.moved && s.home) {
        const c = cfg.current;
        if (c.dragMode === "spring") {
          // Spring back home from wherever it was dropped.
          const n = s.nodes[d.i];
          const h = s.home[d.i];
          n.spring = { x: d.x - h.x, y: d.y - h.y, vx: 0, vy: 0 };
          n.springing = true;
        } else {
          // Stay: the dropped node (and a hub's leaves) take their new homes;
          // everything else eases out of the way.
          const now = performance.now();
          const p = s.from ? easeOutCubic(Math.min(1, (now - s.tweenStart) / TWEEN_MS)) : 1;
          const old = graph.nodes.map((_, i) => ({ ...homeAt(i, p) }));
          const next = old.map((q) => ({ ...q }));
          const ddx = d.x - d.ox;
          const ddy = d.y - d.oy;
          next[d.i] = { x: s.cur[d.i].x, y: s.cur[d.i].y };
          d.children.forEach((ci) => {
            next[ci] = { x: old[ci].x + ddx, y: old[ci].y + ddy };
            clampBox(next[ci], s.sizes[ci], s.W, s.H, c.padding);
          });
          // Only the node just dropped is pinned; everything else (including
          // earlier drops) may shift a little to make room.
          relaxPositions(kinds, next, s.sizes, { W: s.W, H: s.H, P: c.padding, gap: layoutGap(), fixed: new Set([d.i]) });
          [d.i, ...d.children].forEach((mi) => s.userPos.set(graph.nodes[mi].id, { fx: 0, fy: 0 }));
          graph.nodes.forEach((n, i) => {
            if (s.userPos.has(n.id)) s.userPos.set(n.id, { fx: next[i].x / s.W, fy: next[i].y / s.H });
          });
          // Start the tween from where things are on screen right now (no jump).
          const from = old.map((q) => ({ ...q }));
          from[d.i] = { ...next[d.i] };
          d.children.forEach((ci) => (from[ci] = { x: old[ci].x + ddx, y: old[ci].y + ddy }));
          s.from = s.reduced ? null : from;
          s.tweenStart = now;
          s.home = next;
        }
        s.suppressClick = true;
        window.setTimeout(() => (s.suppressClick = false), 0);
      }
      kick();
    };
    const dragStart = (i: number, e: React.PointerEvent) => {
      if (!cfg.current.draggable || e.button !== 0 || !s.home) return;
      const node = graph.nodes[i];
      const children = new Set<number>();
      if (node.kind === "hub") graph.nodes.forEach((n, j) => n.parent === node.id && children.add(j));
      s.drag = { i, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, ox: s.cur[i].x, oy: s.cur[i].y, x: s.cur[i].x, y: s.cur[i].y, moved: false, children };
    };
    api.current = { kick, relayout, dragStart };

    /* ---- Observers ---- */
    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            ([entry]) => {
              s.inView = entry.isIntersecting;
              if (s.inView && s.home) enter();
              setActive();
            },
            { threshold: 0.15 }
          )
        : null;
    if (io) io.observe(map);
    else s.inView = true;

    let lastW = map.clientWidth;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      const wasHidden = !lastW;
      lastW = map.clientWidth;
      if (wasHidden) relayout(false);
      else resizeTimer = window.setTimeout(() => relayout(true), RESIZE_DEBOUNCE);
    });
    ro.observe(map);

    const onVisibility = () => setActive();
    document.addEventListener("visibilitychange", onVisibility);

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotion = () => {
      s.reduced = mq.matches;
      kick();
    };
    onMotion();
    mq.addEventListener?.("change", onMotion);

    map.addEventListener("pointermove", onMapMove);
    map.addEventListener("pointerleave", onMapLeave);
    window.addEventListener("pointermove", onWinMove);
    window.addEventListener("pointerup", onWinUp);
    window.addEventListener("pointercancel", onWinUp);

    relayout(false);
    if (!io) setActive();
    // Re-measure once web fonts are in (label widths change).
    document.fonts?.ready.then(() => alive && relayout(s.entered));

    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(resizeTimer);
      window.clearTimeout(enterTimer);
      io?.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      mq.removeEventListener?.("change", onMotion);
      map.removeEventListener("pointermove", onMapMove);
      map.removeEventListener("pointerleave", onMapLeave);
      window.removeEventListener("pointermove", onWinMove);
      window.removeEventListener("pointerup", onWinUp);
      window.removeEventListener("pointercancel", onWinUp);
      s.active = false;
      s.drag = null;
      api.current = null;
    };
  }, [graph, edges, indexOf]);

  // Padding / seed / fallback changes re-run the layout (smoothly).
  React.useEffect(() => {
    api.current?.relayout(true);
  }, [padding, seed, mobileFallback, breathe, breatheIntensity]);

  // Close an open popover on outside pointerdown or Escape.
  React.useEffect(() => {
    if (!pop) return;
    const i = indexOf.get(pop.id) ?? -1;
    const onDown = (e: PointerEvent) => {
      const wrap = nodeEls.current[i];
      if (wrap && wrap.contains(e.target as Node)) return;
      closeAll();
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pop, indexOf]);

  React.useEffect(() => {
    const t = timers.current;
    return () => {
      window.clearTimeout(t.open);
      window.clearTimeout(t.close);
    };
  }, []);

  cbs.current.dragBegin = (i: number) => {
    window.clearTimeout(timers.current.open);
    window.clearTimeout(timers.current.close);
    rt.current.pinned = false;
    setPop(null);
    setHover(graph.nodes[i].id);
  };

  /* ---------------- Node handlers ---------------- */

  const onEnter = (i: number, e: React.PointerEvent) => {
    if (e.pointerType === "touch" || rt.current.drag?.moved) return;
    const id = graph.nodes[i].id;
    window.clearTimeout(timers.current.close);
    window.clearTimeout(timers.current.open);
    if (rt.current.pinned && pop?.id !== id) rt.current.pinned = false;
    setHover(id);
    timers.current.open = window.setTimeout(() => openPop(i), OPEN_DELAY);
  };

  const scheduleClose = () => {
    window.clearTimeout(timers.current.open);
    window.clearTimeout(timers.current.close);
    if (rt.current.pinned) return;
    timers.current.close = window.setTimeout(() => {
      setPop(null);
      setHover(null);
    }, CLOSE_DELAY);
  };

  const onLeave = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return;
    scheduleClose();
  };

  const onFocus = (i: number, e: React.FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.matches(":focus-visible")) return;
    window.clearTimeout(timers.current.close);
    window.clearTimeout(timers.current.open);
    setHover(graph.nodes[i].id);
    timers.current.open = window.setTimeout(() => openPop(i), OPEN_DELAY);
  };

  /** Focus leaving the node's wrapper (node + its popover) closes the popover. */
  const onBlur = (i: number, e: React.FocusEvent<HTMLDivElement>) => {
    const wrap = nodeEls.current[i];
    if (wrap && e.relatedTarget instanceof Node && wrap.contains(e.relatedTarget)) return; // moving between node and popover
    if (rt.current.pinned) return;
    window.clearTimeout(timers.current.open);
    setPop(null);
    setHover(null);
  };

  const onClick = (i: number, e: React.MouseEvent<HTMLElement>) => {
    const s = rt.current;
    if (s.suppressClick) {
      e.preventDefault();
      return;
    }
    const node = graph.nodes[i];
    const touch = s.pointerType === "touch";
    s.pointerType = "";
    // Touch: the first tap opens the popover; the next tap follows the link.
    if (touch && hasPopover(node) && pop?.id !== node.id) {
      e.preventDefault();
      window.clearTimeout(timers.current.close);
      s.pinned = true;
      setHover(node.id);
      openPop(i);
      return;
    }
    if (node.kind !== "root") cfg.current.onNodeClick?.(node.data as MapHub | MapLeaf);
    if (!node.data.href && hasPopover(node)) {
      if (pop?.id === node.id && s.pinned) closeAll();
      else {
        window.clearTimeout(timers.current.close);
        window.clearTimeout(timers.current.open);
        s.pinned = true;
        setHover(node.id);
        openPop(i);
      }
    }
  };

  const onKeyDown = (i: number, e: React.KeyboardEvent<HTMLDivElement>) => {
    rt.current.pointerType = "";
    if (e.key === "Escape") {
      if (pop || rt.current.held.size) {
        e.preventDefault();
        closeAll();
        innerEls.current[i]?.focus();
      }
      return;
    }
    if (e.target !== innerEls.current[i]) return; // keys inside the popover
    const node = graph.nodes[i];
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!next) return;
    e.preventDefault();
    let siblings: GraphNode[];
    if (node.kind === "root") siblings = [node, ...graph.nodes.filter((n) => n.kind === "hub")];
    else siblings = graph.nodes.filter((n) => n.kind === node.kind && n.parent === node.parent);
    const at = siblings.indexOf(node);
    const target = siblings[(at + next + siblings.length) % siblings.length];
    innerEls.current[indexOf.get(target.id)!]?.focus();
  };

  /* ---------------- Render ---------------- */

  const root = data.root;
  const icon = root.icon ?? <DefaultIcon />;

  const { pts, sizes } = staticLayout;

  return (
    <div
      className={cn("@container/cm relative w-full", THEME, className)}
      style={accentColor ? ({ "--cm-accent": accentColor } as React.CSSProperties) : undefined}
    >
      <div
        ref={mapRef}
        role="group"
        aria-roledescription="network map"
        aria-label={ariaLabel ?? `${root.label} map`}
        data-cm-map=""
        data-entered="false"
        className={cn("group/map relative w-full select-none", mobileFallback === "tree" && "@max-[599px]/cm:hidden")}
        style={{ height: typeof height === "number" ? `${height}px` : height }}
      >
        <noscript
          dangerouslySetInnerHTML={{
            __html:
              "<style>[data-cm-map] [data-cm-inner]{opacity:1!important;translate:none!important;scale:none!important}[data-cm-map] line{stroke-dashoffset:0!important}</style>",
          }}
        />
        <div ref={stageRef} className="absolute left-0 top-0 h-full w-full origin-top-left">
          <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            {edges.map((e, j) => {
              const a = pts.get(e.a)!;
              const b = pts.get(e.b)!;
              const seg = trimSegment(a, sizes.get(e.a)!, b, sizes.get(e.b)!, LINE_GAP) ?? [a.x, a.y, a.x, a.y];
              return (
                <line
                  key={`${e.a}-${e.b}`}
                  ref={(el) => {
                    lineEls.current[j] = el;
                  }}
                  x1={pct(seg[0], SSR_W)}
                  y1={pct(seg[1], SSR_H)}
                  x2={pct(seg[2], SSR_W)}
                  y2={pct(seg[3], SSR_H)}
                  pathLength={1}
                  strokeDasharray="1"
                  strokeDashoffset={1}
                  strokeWidth={1}
                  strokeLinecap="round"
                  style={{ transition: "stroke 200ms ease, opacity 200ms ease" }}
                  className="[stroke:var(--cm-line)]"
                />
              );
            })}
          </svg>

          {graph.nodes.map((node, i) => {
            const p = pts.get(node.id)!;
            const href = node.data.href;
            const Tag = href ? "a" : "button";
            const isOpen = pop?.id === node.id;
            return (
              <div
                key={node.id}
                ref={(el) => {
                  nodeEls.current[i] = el;
                }}
                data-cm-node={node.kind}
                className={cn("group/node absolute will-change-transform [backface-visibility:hidden] data-[dragging=true]:z-30", isOpen && "z-40")}
                style={{ left: pct(p.x, SSR_W), top: pct(p.y, SSR_H), transform: "translate(-50%, -50%)", transition: "opacity 200ms ease" }}
                onPointerEnter={(e) => onEnter(i, e)}
                onPointerLeave={onLeave}
                onKeyDown={(e) => onKeyDown(i, e)}
                onBlur={(e) => onBlur(i, e)}
              >
                <Tag
                  ref={(el: HTMLElement | null) => {
                    innerEls.current[i] = el;
                  }}
                  data-cm-inner=""
                  {...(href ? { href, draggable: false } : { type: "button" as const })}
                  aria-haspopup={hasPopover(node) ? "dialog" : undefined}
                  aria-expanded={hasPopover(node) ? isOpen : undefined}
                  onPointerDown={(e: React.PointerEvent<HTMLElement>) => {
                    rt.current.pointerType = e.pointerType;
                    api.current?.dragStart(i, e);
                  }}
                  onClick={(e: React.MouseEvent<HTMLElement>) => onClick(i, e)}
                  onFocus={(e: React.FocusEvent<HTMLElement>) => onFocus(i, e)}
                  className={cn(
                    // Chip: opaque card background so lines meet the border cleanly.
                    "relative block whitespace-nowrap border bg-[color:var(--cm-card)] border-[color:var(--cm-card-border)]",
                    "shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-none",
                    "opacity-0 transition-[opacity,translate,scale,color,border-color,box-shadow] ease-out group-data-[entered=true]/map:opacity-100",
                    "hover:border-[color:var(--cm-line-active)]",
                    "group-data-[dragging=true]/node:border-[color:var(--cm-line-active)] group-data-[dragging=true]/node:shadow-[0_10px_28px_rgba(0,0,0,0.10)] dark:group-data-[dragging=true]/node:shadow-[0_10px_28px_rgba(0,0,0,0.5)]",
                    "motion-reduce:translate-y-0 motion-reduce:scale-100 motion-reduce:duration-200",
                    ring,
                    draggable && "cursor-grab touch-none group-data-[dragging=true]/node:cursor-grabbing",
                    node.kind === "root" &&
                      cn(
                        "flex items-center gap-2.5 rounded-2xl py-2 pl-2.5 pr-4 font-sans duration-500",
                        "scale-[0.96] group-data-[entered=true]/map:scale-100"
                      ),
                    node.kind === "hub" &&
                      cn(
                        "rounded-full px-3.5 py-1.5 font-mono text-[14px] font-medium leading-tight tracking-tight text-[color:var(--cm-ink)] duration-500 @max-[899px]/cm:text-[12.5px]",
                        "translate-y-1.5 group-data-[entered=true]/map:translate-y-0"
                      ),
                    node.kind === "leaf" &&
                      cn(
                        "flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[12px] leading-snug duration-500 @max-[899px]/cm:text-[11px]",
                        "text-[color:var(--cm-muted)] hover:text-[color:var(--cm-ink)] focus-visible:text-[color:var(--cm-ink)]",
                        isOpen && "border-[color:var(--cm-line-active)] text-[color:var(--cm-ink)]"
                      )
                  )}
                >
                  {node.kind === "root" ? (
                    <>
                      <span className="flex size-9 shrink-0 items-center justify-center @max-[899px]/cm:size-7">{icon}</span>
                      <span className="text-[30px] font-semibold leading-none tracking-[-0.035em] text-[color:var(--cm-ink)] @max-[899px]/cm:text-[24px]">
                        {root.label}
                      </span>
                    </>
                  ) : (
                    <>
                      {node.label}
                      {node.kind === "leaf" && (node.data as MapLeaf).badge && <Badge badge={(node.data as MapLeaf).badge!} />}
                    </>
                  )}
                </Tag>

                {isOpen && nodeEls.current[i] && (
                  <MapPopover
                    node={node.data as MapHub | MapLeaf}
                    anchor={nodeEls.current[i]!}
                    bounds={mapRef.current}
                    away={pop.away}
                    renderPopover={renderPopover}
                    onPointerEnter={() => window.clearTimeout(timers.current.close)}
                    onPointerLeave={scheduleClose}
                    onLinkClick={() => cfg.current.onNodeClick?.(node.data as MapHub | MapLeaf)}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>

      {mobileFallback === "tree" && (
        <div className="hidden @max-[599px]/cm:block">
          <TreeFallback data={data} icon={icon} renderPopover={renderPopover} onNodeClick={onNodeClick} />
        </div>
      )}

      {/* Screen-reader outline with the same structure. */}
      <ul className="sr-only" aria-label={`${root.label} outline`}>
        <li>
          {root.label}
          <ul>
            {data.hubs.map((hub) => (
              <li key={hub.id}>
                {hub.label}
                {hub.description ? ` — ${hub.description}` : ""}
                <ul>
                  {hub.leaves.map((leaf) => (
                    <li key={leaf.id}>
                      {leaf.label}
                      {leaf.badge ? ` (${leaf.badge})` : ""}
                      {leaf.description ? ` — ${leaf.description}` : ""}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </li>
      </ul>
    </div>
  );
}

/** Default root mark: a tiny constellation in the accent colour (ink by default). */
function DefaultIcon() {
  return (
    <svg viewBox="0 0 32 32" aria-hidden className="size-full" fill="none">
      <path d="M6 23 13 10l9 5 5-10" stroke="var(--cm-accent)" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" opacity="0.55" />
      <circle cx="6" cy="23" r="2.6" fill="var(--cm-accent)" />
      <circle cx="13" cy="10" r="3.2" fill="var(--cm-accent)" />
      <circle cx="22" cy="15" r="2.4" fill="var(--cm-accent)" />
      <circle cx="27" cy="5" r="1.9" fill="var(--cm-accent)" />
    </svg>
  );
}

export default ConstellationMap;
