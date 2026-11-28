/**
 * Media Sphere — pure math helpers (no DOM, no React).
 *
 * Coordinate system
 * -----------------
 * We use CSS's 3D space: +x right, +y DOWN, +z towards the viewer.
 * The camera sits at the sphere's centre and looks down -z.
 *
 * A card at longitude `lon` / latitude `lat` is placed with
 *     rotateY(lon) rotateX(lat) translateZ(-R)
 * CSS applies the right-most function first, so the card's centre ends up at
 *     Ry(lon) · Rx(lat) · (0, 0, -R)
 * which gives the unit direction
 *     d = (-sin(lon)·cos(lat),  sin(lat),  -cos(lon)·cos(lat))
 * (positive latitude = below the horizon because +y points down).
 *
 * The world container is rotated with
 *     translateZ(P) rotateX(pitch) rotateY(yaw)
 * so a card's direction in CAMERA space is  v = Rx(pitch) · Ry(yaw) · d.
 * The camera looks along -z, therefore the angle between the card and the
 * centre of view is  θ = acos(-v.z).
 */

export const DEG = Math.PI / 180;

/* ------------------------------------------------------------------ */
/* Small utilities                                                    */
/* ------------------------------------------------------------------ */

export const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

/** Hermite smoothstep: 0 below `e0`, 1 above `e1`, smooth in between. */
export function smoothstep(e0: number, e1: number, x: number) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * Deterministic PRNG (mulberry32). Integer maths only, so the server and every
 * browser produce the same sequence — required for a hydration-safe layout.
 */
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

/** Round to a fixed number of decimals (keeps SSR / client style strings identical). */
export const round = (v: number, d = 3) => {
  const f = 10 ** d;
  return Math.round(v * f) / f;
};

/* ------------------------------------------------------------------ */
/* Layout                                                             */
/* ------------------------------------------------------------------ */

export interface SphereSlot {
  /** Longitude in degrees (rotation around the vertical axis). */
  lon: number;
  /** Latitude in degrees (positive = below the horizon). */
  lat: number;
  /** Unit direction vector from the sphere centre to the card. */
  x: number;
  y: number;
  z: number;
}

export function directionFromLonLat(lon: number, lat: number): [number, number, number] {
  const cl = Math.cos(lat * DEG);
  return [-Math.sin(lon * DEG) * cl, Math.sin(lat * DEG), -Math.cos(lon * DEG) * cl];
}

export interface BuildSlotsOptions {
  /** Ring latitudes in degrees. */
  rings: number[];
  /** Arc spacing between card centres inside a ring, in degrees. */
  spacing: number;
  /** Hard cap on the number of slots (cards rendered). */
  max: number;
  /** Max random longitude offset in degrees. */
  jitterLon?: number;
  /** Max random latitude offset in degrees. Kept small so tight rings never overlap. */
  jitterLat?: number;
  seed?: number;
}

/**
 * Places slots on latitude rings. The longitude step of each ring is divided
 * by cos(lat) so the arc distance between neighbours — and therefore the
 * on-screen density — stays the same on every ring. Alternate rings are
 * offset by half a step and every slot gets a small seeded jitter so the
 * result reads as an organic cloud rather than a grid.
 *
 * Slots are returned sorted by their angle from the initial view direction,
 * so item #0 lands closest to the centre and repeated items fill the back.
 */
export function buildSlots({ rings, spacing, max, jitterLon = 4, jitterLat = 1.5, seed = 7 }: BuildSlotsOptions): SphereSlot[] {
  const counts = (step: number) =>
    rings.map((lat) => Math.max(1, Math.round((360 * Math.max(Math.cos(lat * DEG), 0.05)) / step)));

  // If the rings would produce more than `max` cards, widen the spacing until they fit.
  let step = Math.max(spacing, 6);
  let perRing = counts(step);
  for (let guard = 0; perRing.reduce((a, b) => a + b, 0) > max && guard < 60; guard++) {
    step *= 1.05;
    perRing = counts(step);
  }

  const rand = mulberry32(seed);
  const slots: SphereSlot[] = [];

  rings.forEach((ringLat, r) => {
    const n = perRing[r];
    const lonStep = 360 / n;
    const offset = r % 2 === 0 ? 0 : lonStep / 2;
    for (let i = 0; i < n; i++) {
      const lon = round(i * lonStep + offset + (rand() * 2 - 1) * jitterLon, 2);
      const lat = round(ringLat + (rand() * 2 - 1) * jitterLat, 2);
      const [x, y, z] = directionFromLonLat(lon, lat);
      slots.push({ lon, lat, x, y, z });
    }
  });

  // Closest to the initial forward direction (0, 0, -1) first.
  return slots.sort((a, b) => a.z - b.z);
}

/* ------------------------------------------------------------------ */
/* Per-frame camera math                                              */
/* ------------------------------------------------------------------ */

/**
 * Cosine of the angle between a card direction and the camera's forward axis,
 * given the precomputed sin/cos of the current yaw and pitch.
 *
 *   Ry(yaw):   z1 = -sin(yaw)·x + cos(yaw)·z
 *   Rx(pitch): z2 =  sin(pitch)·y + cos(pitch)·z1
 *   forward = -z  →  cosθ = -z2
 *
 * Only the z component is needed, so this is 4 multiplies per card.
 */
export function forwardCos(x: number, y: number, z: number, sinYaw: number, cosYaw: number, sinPitch: number, cosPitch: number) {
  const z1 = -sinYaw * x + cosYaw * z;
  return -(sinPitch * y + cosPitch * z1);
}

/** Angle (degrees) between a card and the centre of view. */
export function angleFromCentre(x: number, y: number, z: number, yaw: number, pitch: number) {
  const c = forwardCos(x, y, z, Math.sin(yaw * DEG), Math.cos(yaw * DEG), Math.sin(pitch * DEG), Math.cos(pitch * DEG));
  return Math.acos(clamp(c, -1, 1)) / DEG;
}

/* ------------------------------------------------------------------ */
/* Depth cues                                                         */
/* ------------------------------------------------------------------ */

/** Blur starts at 18° and reaches its maximum at 70°. */
export const BLUR_START = 18;
export const BLUR_END = 70;
/** Opacity / saturation fall off between these angles. */
export const FADE_START = 12;
export const FADE_END = 72;
/** Cards further than this are hidden. Kept below 90° so no card ever crosses the camera plane (which causes clipping artefacts in Safari/Firefox). */
export const CULL_ANGLE = 80;
/** Videos play only inside this cone. */
export const VIDEO_ANGLE = 45;
/** Saturation at the edges. */
export const EDGE_SATURATE = 0.7;

export interface DepthCue {
  /** 0 = sharp, 1 = max blur. */
  blurT: number;
  /** 0 = centre, 1 = edge (drives opacity and saturation). */
  fadeT: number;
  hidden: boolean;
}

export function depthCue(theta: number): DepthCue {
  return {
    blurT: smoothstep(BLUR_START, BLUR_END, theta),
    fadeT: smoothstep(FADE_START, FADE_END, theta),
    hidden: theta > CULL_ANGLE,
  };
}

/** CSS `filter` for a cue. Returns "none" when the card is crisp so the browser can skip the filter pass. */
export function filterFor(blurT: number, fadeT: number, maxBlur: number) {
  const blur = round(blurT * maxBlur, 2);
  const sat = round(1 - fadeT * (1 - EDGE_SATURATE), 3);
  if (blur < 0.05 && sat > 0.995) return "none";
  return `blur(${blur}px) saturate(${sat})`;
}

export function opacityFor(fadeT: number, minOpacity: number) {
  return round(1 - fadeT * (1 - minOpacity), 3);
}

/** The yaw equivalent to `target` (mod 360) that is closest to `current`, so the camera takes the short way round. */
export function nearestAngle(current: number, target: number) {
  return target + 360 * Math.round((current - target) / 360);
}
