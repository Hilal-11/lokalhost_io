/**
 * Constellation Map — motion helpers (pure functions, no DOM).
 *
 * "Breathing" = each node drifts around its home position along a sum of two
 * slow sines per axis, with its own seeded phases and frequencies, so the
 * motion never visibly repeats or syncs up.
 */

import { hashString, mulberry32, type NodeKind } from "./layout";

export interface Breath {
  amp: number;
  fx1: number;
  fx2: number;
  fy1: number;
  fy2: number;
  px1: number;
  px2: number;
  py1: number;
  py2: number;
}

/** Drift amplitude in px per node kind (multiplied by `breatheIntensity`). */
export const AMPLITUDE: Record<NodeKind, number> = { root: 2, hub: 5, leaf: 8 };

const TAU = Math.PI * 2;

/** Frequencies 0.08–0.18 Hz: one full breath every ~6–12 s. */
export function breathFor(id: string, kind: NodeKind, seed: number): Breath {
  const r = mulberry32(hashString(id) ^ seed);
  const f = () => 0.08 + r() * 0.1;
  return {
    amp: AMPLITUDE[kind],
    fx1: f(),
    fx2: f(),
    fy1: f(),
    fy2: f(),
    px1: r() * TAU,
    px2: r() * TAU,
    py1: r() * TAU,
    py2: r() * TAU,
  };
}

/** Offset in px at time `t` (seconds). */
export function breathOffset(b: Breath, t: number, intensity: number): [number, number] {
  const a = b.amp * intensity;
  return [
    a * (Math.sin(t * TAU * b.fx1 + b.px1) * 0.6 + Math.sin(t * TAU * b.fx2 + b.px2) * 0.4),
    a * (Math.sin(t * TAU * b.fy1 + b.py1) * 0.6 + Math.sin(t * TAU * b.fy2 + b.py2) * 0.4),
  ];
}

/** Whole-graph breath: 1 → 1.008 → 1 over 8 s. */
export function globalScale(t: number) {
  return 1 + 0.004 * (1 - Math.cos((t * TAU) / 8));
}

export interface Spring {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** One frame (60fps-normalised) of a spring pulling the offset back to 0. */
export function stepSpring(s: Spring, k = 0.08, damping = 0.82, frames = 1) {
  for (let i = 0; i < frames; i++) {
    s.vx = (s.vx - s.x * k) * damping;
    s.vy = (s.vy - s.y * k) * damping;
    s.x += s.vx;
    s.y += s.vy;
  }
  if (Math.abs(s.x) < 0.05 && Math.abs(s.y) < 0.05 && Math.abs(s.vx) < 0.05 && Math.abs(s.vy) < 0.05) {
    s.x = s.y = s.vx = s.vy = 0;
    return false;
  }
  return true;
}

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
