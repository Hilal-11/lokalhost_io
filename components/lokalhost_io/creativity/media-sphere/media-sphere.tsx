"use client";

/**
 * MediaSphere — an immersive, draggable 3D gallery.
 *
 * Image / video cards are laid out on the INSIDE of a sphere and the camera
 * sits at its centre. Dragging turns the camera. Cards near the centre of view
 * are crisp; towards the edges they blur, fade and desaturate.
 *
 * Built with plain CSS 3D transforms and one requestAnimationFrame loop:
 *  - no three.js, no animation library, zero runtime deps besides React;
 *  - nothing animated lives in React state — yaw / pitch / velocity are refs
 *    and styles are written straight to the DOM;
 *  - only the world container is transformed per frame; per-card filter and
 *    opacity are written only when they changed noticeably.
 *
 * See ./sphere-math.ts for the coordinate system and the 3D maths.
 */

import * as React from "react";
import { cn } from "@/lib/utils";
import {
  CULL_ANGLE,
  DEG,
  VIDEO_ANGLE,
  angleFromCentre,
  buildSlots,
  clamp,
  depthCue,
  easeInOutCubic,
  filterFor,
  forwardCos,
  nearestAngle,
  opacityFor,
  round,
  type SphereSlot,
} from "./sphere-math";

/* ------------------------------------------------------------------ */
/* Types                                                              */
/* ------------------------------------------------------------------ */

export type SphereItem = {
  id: string;
  type: "image" | "video";
  src: string;
  /** Shown while a video is paused or not loaded yet. */
  poster?: string;
  alt: string;
  /** Renders the card as a link. */
  href?: string;
};

export interface MediaSphereProps {
  items: SphereItem[];
  /** Sphere radius in px for a 1000px-wide stage. Scales with the stage width (×0.5 – ×1.6). Defaults to 900. */
  radius?: number;
  /** CSS perspective in px (scaled like `radius`). Equal to `radius` keeps the centre card at its natural size. Defaults to 900. */
  perspective?: number;
  /** Ring latitudes in degrees; negative = above the horizon. Defaults to [-19.5, -6.5, 6.5, 19.5] (four tight rows that all fit in view). */
  rings?: number[];
  /** Arc spacing between neighbouring cards in a ring, in degrees. Defaults to 24. */
  spacing?: number;
  /** Card width. Numbers are px. Defaults to "clamp(140px, 22cqw, 320px)" (22% of the stage). */
  cardWidth?: number | string;
  /** Starting yaw in degrees. Defaults to 0. */
  initialYaw?: number;
  autoRotate?: boolean;
  /** Idle drift in degrees per second. Defaults to 2. */
  autoRotateSpeed?: number;
  /** Degrees of rotation per dragged pixel. Defaults to 0.15. */
  dragSensitivity?: number;
  /** Velocity multiplier per 60fps frame after release. Defaults to 0.94. */
  friction?: number;
  /** Max up/down look angle in degrees. 0 = horizontal-only rotation (no tilt from drag, keys or focus). Defaults to 0. */
  maxPitch?: number;
  /** Blur in px at the edges. Defaults to 8. */
  maxBlur?: number;
  /** Opacity at the edges. Defaults to 0.25. */
  minOpacity?: number;
  /** Repeat items so every slot is filled. Defaults to true. */
  fill?: boolean;
  /** Use touch-action: none so the page never scrolls while a finger drags on the stage (and touch can tilt when maxPitch > 0). Defaults to false. */
  lockScroll?: boolean;
  /** Rotate with the mouse wheel / trackpad (blocks page scroll over the stage). Defaults to false. */
  wheelRotate?: boolean;
  /** Smoothly turn a clicked card to the centre. Defaults to true. */
  focusOnClick?: boolean;
  /** Fade the stage into the background on all four sides. Defaults to true. */
  edgeFade?: boolean;
  onItemClick?: (item: SphereItem, index: number) => void;
  /** Replace the default image / video content of a card. */
  renderItem?: (item: SphereItem, index: number) => React.ReactNode;
  className?: string;
  cardClassName?: string;
  style?: React.CSSProperties;
  id?: string;
  /** Accessible name of the gallery region. Defaults to "Media gallery". */
  "aria-label"?: string;
  /** Overlay centred above the stage (headline, CTA…). It ignores pointer events except on links, buttons and inputs. */
  children?: React.ReactNode;
}

/* ------------------------------------------------------------------ */
/* Constants                                                          */
/* ------------------------------------------------------------------ */

const DEFAULT_RINGS = [-19.5, -6.5, 6.5, 19.5];
const MAX_CARDS = 60;
const FRAME_MS = 1000 / 60;
const DRAG_THRESHOLD = 5; // px — below this a press is a click, never a drag
const RESUME_DELAY = 2000; // ms of calm before auto-rotate resumes
const RESUME_EASE = 600; // ms to ease back to full auto-rotate speed
const KEY_STEP = 10; // degrees per arrow press
const KEY_DURATION = 450;
const FOCUS_DURATION = 750;
const MAX_VELOCITY = 24; // deg / frame — tames wild flicks
const REDUCED_MAX_BLUR = 3;
const CHANGE_EPSILON = 0.02;

const useIsoLayoutEffect = typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

// Ids for the screen-reader hint are assigned after mount, so they can never
// cause a hydration mismatch (useId values shift if any ancestor renders
// differently on the server and the client).
let hintCounter = 0;

type Card = { slot: SphereSlot; item: SphereItem; itemIndex: number; clone: boolean };

type Tween = { fromYaw: number; fromPitch: number; toYaw: number; toPitch: number; start: number; duration: number };

const EDGE_MASK =
  "linear-gradient(to right, transparent, #000 12%, #000 88%, transparent), linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent)";

/* ------------------------------------------------------------------ */
/* Component                                                          */
/* ------------------------------------------------------------------ */

export function MediaSphere({
  items,
  radius = 900,
  perspective = 900,
  rings = DEFAULT_RINGS,
  spacing = 24,
  cardWidth,
  initialYaw = 0,
  autoRotate = true,
  autoRotateSpeed = 2,
  dragSensitivity = 0.15,
  friction = 0.94,
  maxPitch = 0,
  maxBlur = 8,
  minOpacity = 0.25,
  fill = true,
  lockScroll = false,
  wheelRotate = false,
  focusOnClick = true,
  edgeFade = true,
  onItemClick,
  renderItem,
  className,
  cardClassName,
  style,
  id,
  "aria-label": ariaLabel = "Media gallery",
  children,
}: MediaSphereProps) {
  const hintRef = React.useRef<HTMLParagraphElement>(null);
  const rootRef = React.useRef<HTMLElement>(null);
  const worldRef = React.useRef<HTMLDivElement>(null);
  const cardEls = React.useRef<(HTMLElement | null)[]>([]);
  const videoEls = React.useRef<(HTMLVideoElement | null)[]>([]);

  /* ---------------- Layout (pure, SSR-safe) ---------------- */

  const ringsKey = rings.join(",");
  const cards = React.useMemo<Card[]>(() => {
    if (!items.length) return [];
    const slots = buildSlots({ rings: ringsKey.split(",").map(Number), spacing, max: MAX_CARDS });
    const count = fill ? slots.length : Math.min(items.length, slots.length);
    return slots.slice(0, count).map((slot, i) => ({
      slot,
      item: items[i % items.length],
      itemIndex: i % items.length,
      clone: i >= items.length,
    }));
  }, [items, ringsKey, spacing, fill]);

  /* ---------------- Mutable animation state ---------------- */

  const state = React.useRef({
    yaw: initialYaw,
    pitch: 0,
    vYaw: 0,
    vPitch: 0,
    tween: null as Tween | null,
    dragging: false,
    hovered: false,
    reduced: false,
    active: false, // on-screen AND tab visible
    lastInteraction: -Infinity,
    // pointer tracking
    pointerId: null as number | null,
    pointerType: "",
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    lastT: 0,
    suppressClick: false,
    // last values written to the DOM
    appliedYaw: NaN,
    appliedPitch: NaN,
    lastBlur: new Float32Array(0),
    lastFade: new Float32Array(0),
    lastHidden: new Int8Array(0), // -1 unknown, 0 visible, 1 hidden
    playing: new Uint8Array(0),
  });

  // Latest props for the long-lived listeners (written after every render).
  const cfg = React.useRef({
    cards,
    autoRotate,
    autoRotateSpeed,
    dragSensitivity,
    friction,
    maxPitch,
    maxBlur,
    minOpacity,
    lockScroll,
    focusOnClick,
    onItemClick,
  });

  const api = React.useRef<{
    apply: (force: boolean) => void;
    kick: () => void;
    focusCard: (i: number) => void;
    rotateBy: (dYaw: number, dPitch: number) => void;
  } | null>(null);

  /* ---------------- Per-frame DOM writer ---------------- */

  const apply = React.useCallback((force: boolean) => {
    const s = state.current;
    const c = cfg.current;
    const world = worldRef.current;
    if (!world) return;
    if (!force && s.yaw === s.appliedYaw && s.pitch === s.appliedPitch) return;
    s.appliedYaw = s.yaw;
    s.appliedPitch = s.pitch;

    // 1. Rotate the world. translateZ(P) moves the sphere centre onto the
    //    camera (the eye sits `perspective` px in front of the screen).
    world.style.transform = `translateZ(var(--ms-p)) rotateX(${round(s.pitch, 3)}deg) rotateY(${round(s.yaw, 3)}deg)`;

    // 2. Depth cues. Direction vectors are precomputed; per card we only do
    //    one partial rotation (4 multiplies) and an acos.
    const sy = Math.sin(s.yaw * DEG);
    const cy = Math.cos(s.yaw * DEG);
    const sp = Math.sin(s.pitch * DEG);
    const cp = Math.cos(s.pitch * DEG);
    const blurMax = s.reduced ? Math.min(c.maxBlur, REDUCED_MAX_BLUR) : c.maxBlur;
    const canPlay = s.active && !s.reduced;
    const cardsNow = c.cards;

    for (let i = 0; i < cardsNow.length; i++) {
      const el = cardEls.current[i];
      if (!el) continue;
      const { slot, clone, item } = cardsNow[i];
      const theta = Math.acos(clamp(forwardCos(slot.x, slot.y, slot.z, sy, cy, sp, cp), -1, 1)) / DEG;

      // Cull cards that are far off-axis or behind the camera.
      const hidden = theta > CULL_ANGLE ? 1 : 0;
      if (force || hidden !== s.lastHidden[i]) {
        s.lastHidden[i] = hidden;
        el.style.visibility = hidden ? "hidden" : "";
        if (!clone) {
          if (hidden) el.setAttribute("aria-hidden", "true");
          else el.removeAttribute("aria-hidden");
          if (item.href) el.tabIndex = hidden ? -1 : 0;
        }
      }

      if (!hidden) {
        const { blurT, fadeT } = depthCue(theta);
        const lb = s.lastBlur[i];
        const lf = s.lastFade[i];
        const changed =
          force ||
          Math.abs(blurT - lb) > CHANGE_EPSILON ||
          Math.abs(fadeT - lf) > CHANGE_EPSILON ||
          // always settle exactly on the end values
          ((blurT === 0 || blurT === 1) && blurT !== lb) ||
          ((fadeT === 0 || fadeT === 1) && fadeT !== lf);
        if (changed) {
          s.lastBlur[i] = blurT;
          s.lastFade[i] = fadeT;
          el.style.filter = filterFor(blurT, fadeT, blurMax);
          el.style.opacity = String(opacityFor(fadeT, c.minOpacity));
        }
      }

      // Only videos near the centre play.
      const video = videoEls.current[i];
      if (video) {
        const play = canPlay && theta < VIDEO_ANGLE ? 1 : 0;
        if (force || play !== s.playing[i]) {
          s.playing[i] = play;
          if (play) video.play().catch(() => {});
          else if (!video.paused) video.pause();
        }
      }
    }
  }, []);

  /* ---------------- Keep config + caches in sync ---------------- */

  useIsoLayoutEffect(() => {
    cfg.current = {
      cards,
      autoRotate,
      autoRotateSpeed,
      dragSensitivity,
      friction,
      maxPitch,
      maxBlur,
      minOpacity,
      lockScroll,
      focusOnClick,
      onItemClick,
    };
  });

  // New layout → collect videos, reset caches.
  useIsoLayoutEffect(() => {
    const s = state.current;
    const n = cards.length;
    cardEls.current.length = n;
    videoEls.current = cardEls.current.map((el) => {
      const v = el?.querySelector<HTMLVideoElement>("video[data-media-sphere-video]") ?? null;
      if (v) v.muted = true; // React doesn't always reflect `muted`; autoplay requires it
      return v;
    });
    s.lastBlur = new Float32Array(n).fill(NaN);
    s.lastFade = new Float32Array(n).fill(NaN);
    s.lastHidden = new Int8Array(n).fill(-1);
    s.playing = new Uint8Array(n);
  }, [cards]);

  // After every render re-assert the live styles (React may have written the
  // static initial ones back if a style-affecting prop changed).
  useIsoLayoutEffect(() => {
    apply(true);
  });

  /* ---------------- Loop, input, observers ---------------- */

  React.useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const s = state.current;
    let raf = 0;
    let last = 0;
    let inView = typeof IntersectionObserver === "undefined";
    let suppressTimer = 0;

    const frame = (now: number) => {
      raf = 0;
      const c = cfg.current;
      const dt = Math.min(now - last, 50); // avoid jumps after a stall
      last = now;
      const k = dt / FRAME_MS;
      let moving = false;

      if (s.tween) {
        const t = clamp((now - s.tween.start) / s.tween.duration, 0, 1);
        const e = easeInOutCubic(t);
        s.yaw = s.tween.fromYaw + (s.tween.toYaw - s.tween.fromYaw) * e;
        s.pitch = s.tween.fromPitch + (s.tween.toPitch - s.tween.fromPitch) * e;
        if (t >= 1) s.tween = null;
        else moving = true;
        s.lastInteraction = now;
      } else if (!s.dragging && (s.vYaw !== 0 || s.vPitch !== 0)) {
        // Inertia, frame-rate independent: friction^(dt / 16.67ms).
        s.yaw += s.vYaw * k;
        const p = s.pitch + s.vPitch * k;
        s.pitch = clamp(p, -c.maxPitch, c.maxPitch);
        if (s.pitch !== p) s.vPitch = 0;
        const f = Math.pow(c.friction, k);
        s.vYaw *= f;
        s.vPitch *= f;
        if (Math.abs(s.vYaw) < 0.01) s.vYaw = 0;
        if (Math.abs(s.vPitch) < 0.01) s.vPitch = 0;
        moving = s.vYaw !== 0 || s.vPitch !== 0;
        s.lastInteraction = now;
      }

      const wantsAuto = c.autoRotate && !s.reduced && !s.dragging && !s.hovered && !moving && !s.tween;
      if (wantsAuto) {
        const idle = now - s.lastInteraction;
        if (idle > RESUME_DELAY) {
          const ramp = easeInOutCubic(clamp((idle - RESUME_DELAY) / RESUME_EASE, 0, 1));
          s.yaw += c.autoRotateSpeed * (dt / 1000) * ramp;
        }
      }

      // Keep yaw small so float precision never degrades.
      if (!s.tween && Math.abs(s.yaw) > 3600) {
        s.yaw %= 360;
        s.appliedYaw = NaN;
      }

      apply(false);
      if (s.dragging || moving || s.tween || wantsAuto) raf = requestAnimationFrame(frame);
    };

    const kick = () => {
      if (raf || !s.active) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const setActive = () => {
      const next = inView && document.visibilityState !== "hidden";
      if (next === s.active) return;
      s.active = next;
      if (next) {
        apply(true);
        kick();
      } else {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        apply(true); // pauses videos (canPlay is false)
      }
    };

    const startTween = (toYaw: number, toPitch: number, duration: number) => {
      s.vYaw = s.vPitch = 0;
      s.lastInteraction = performance.now();
      if (s.reduced || duration <= 0) {
        s.tween = null;
        s.yaw = toYaw;
        s.pitch = toPitch;
        apply(false);
        return;
      }
      s.tween = { fromYaw: s.yaw, fromPitch: s.pitch, toYaw, toPitch, start: performance.now(), duration };
      kick();
    };

    const rotateBy = (dYaw: number, dPitch: number) => {
      const c = cfg.current;
      const baseYaw = s.tween ? s.tween.toYaw : s.yaw;
      const basePitch = s.tween ? s.tween.toPitch : s.pitch;
      startTween(baseYaw + dYaw, clamp(basePitch + dPitch, -c.maxPitch, c.maxPitch), KEY_DURATION);
    };

    // To centre a card at (lon, lat): yaw = -lon, pitch = -lat (see sphere-math.ts).
    const focusCard = (i: number) => {
      const card = cfg.current.cards[i];
      if (!card) return;
      startTween(
        nearestAngle(s.yaw, -card.slot.lon),
        clamp(-card.slot.lat, -cfg.current.maxPitch, cfg.current.maxPitch),
        FOCUS_DURATION
      );
    };

    api.current = { apply, kick, focusCard, rotateBy };

    /* ---- Pointer: drag to look around ---- */

    const onPointerDown = (e: PointerEvent) => {
      if (s.pointerId !== null) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      s.pointerId = e.pointerId;
      s.pointerType = e.pointerType;
      s.startX = s.lastX = e.clientX;
      s.startY = s.lastY = e.clientY;
      s.lastT = e.timeStamp;
      // "Catch" the sphere: stop inertia and any running tween.
      s.vYaw = s.vPitch = 0;
      s.tween = null;
      s.lastInteraction = performance.now();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerId !== s.pointerId) return;
      const c = cfg.current;

      if (!s.dragging) {
        if (Math.hypot(e.clientX - s.startX, e.clientY - s.startY) < DRAG_THRESHOLD) return;
        s.dragging = true;
        try {
          root.setPointerCapture(e.pointerId);
        } catch {}
        root.dataset.dragging = "true";
        s.lastX = e.clientX;
        s.lastY = e.clientY;
        s.lastT = e.timeStamp;
        kick();
        return;
      }

      const dx = e.clientX - s.lastX;
      const dy = e.clientY - s.lastY;
      const dt = Math.max(1, e.timeStamp - s.lastT);
      // Content follows the pointer: dragging left turns the sphere left.
      const dYaw = -dx * c.dragSensitivity;
      // In the default touch mode vertical swipes belong to the page.
      // Horizontal-only when maxPitch is 0 (the default).
      const dPitch = c.maxPitch <= 0 || (s.pointerType === "touch" && !c.lockScroll) ? 0 : dy * c.dragSensitivity;

      s.yaw += dYaw;
      s.pitch = clamp(s.pitch + dPitch, -c.maxPitch, c.maxPitch);

      // Velocity in degrees per 60fps frame, lightly smoothed.
      const vy = clamp((dYaw / dt) * FRAME_MS, -MAX_VELOCITY, MAX_VELOCITY);
      const vp = clamp((dPitch / dt) * FRAME_MS, -MAX_VELOCITY, MAX_VELOCITY);
      s.vYaw = s.vYaw * 0.2 + vy * 0.8;
      s.vPitch = s.vPitch * 0.2 + vp * 0.8;

      s.lastX = e.clientX;
      s.lastY = e.clientY;
      s.lastT = e.timeStamp;
      s.lastInteraction = performance.now();
      kick();
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (e.pointerId !== s.pointerId) return;
      s.pointerId = null;
      if (!s.dragging) return;
      s.dragging = false;
      delete root.dataset.dragging;
      try {
        root.releasePointerCapture(e.pointerId);
      } catch {}
      // No fling if the pointer rested before release, the gesture was cancelled, or motion is reduced.
      if (e.type === "pointercancel" || e.timeStamp - s.lastT > 80 || s.reduced) s.vYaw = s.vPitch = 0;
      s.lastInteraction = performance.now();
      // The click that follows a drag must never reach a card.
      s.suppressClick = true;
      window.clearTimeout(suppressTimer);
      suppressTimer = window.setTimeout(() => (s.suppressClick = false), 0);
      kick();
    };

    const onClickCapture = (e: MouseEvent) => {
      if (!s.suppressClick) return;
      s.suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    };

    const onPointerEnter = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      s.hovered = true;
    };
    const onPointerLeave = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      s.hovered = false;
      s.lastInteraction = performance.now();
      kick();
    };

    /* ---- Observers ---- */

    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            ([entry]) => {
              inView = entry.isIntersecting;
              setActive();
            },
            { rootMargin: "100px" }
          )
        : null;
    io?.observe(root);

    const onVisibility = () => setActive();
    document.addEventListener("visibilitychange", onVisibility);

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onMotionPref = () => {
      s.reduced = mq.matches;
      if (s.reduced) {
        s.vYaw = s.vPitch = 0;
        s.tween = null;
      }
      apply(true);
      kick();
    };
    onMotionPref();
    mq.addEventListener?.("change", onMotionPref);

    root.addEventListener("pointerdown", onPointerDown);
    root.addEventListener("pointermove", onPointerMove);
    root.addEventListener("pointerup", onPointerEnd);
    root.addEventListener("pointercancel", onPointerEnd);
    root.addEventListener("pointerenter", onPointerEnter);
    root.addEventListener("pointerleave", onPointerLeave);
    root.addEventListener("click", onClickCapture, true);

    setActive();

    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(suppressTimer);
      io?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      mq.removeEventListener?.("change", onMotionPref);
      root.removeEventListener("pointerdown", onPointerDown);
      root.removeEventListener("pointermove", onPointerMove);
      root.removeEventListener("pointerup", onPointerEnd);
      root.removeEventListener("pointercancel", onPointerEnd);
      root.removeEventListener("pointerenter", onPointerEnter);
      root.removeEventListener("pointerleave", onPointerLeave);
      root.removeEventListener("click", onClickCapture, true);
      videoEls.current.forEach((v) => v?.pause());
      s.active = false;
      s.dragging = false;
      s.pointerId = null;
      api.current = null;
    };
  }, [apply]);

  // Link the hidden instructions to the region (client-only id, see hintCounter).
  React.useEffect(() => {
    const root = rootRef.current;
    const hint = hintRef.current;
    if (!root || !hint) return;
    hint.id = `media-sphere-hint-${++hintCounter}`;
    root.setAttribute("aria-describedby", hint.id);
  }, []);

  // Optional wheel rotation. Needs a non-passive listener to stop page scroll.
  React.useEffect(() => {
    const root = rootRef.current;
    if (!root || !wheelRotate) return;
    const onWheel = (e: WheelEvent) => {
      const s = state.current;
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? root.clientHeight : 1;
      s.tween = null;
      s.vYaw = 0;
      s.yaw += (e.deltaY + e.deltaX) * unit * 0.06;
      s.lastInteraction = performance.now();
      api.current?.apply(false);
      api.current?.kick();
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, [wheelRotate]);

  /* ---------------- React handlers ---------------- */

  const onKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-KEY_STEP, 0],
      ArrowRight: [KEY_STEP, 0],
      ArrowUp: [0, KEY_STEP],
      ArrowDown: [0, -KEY_STEP],
    };
    const step = steps[e.key];
    // Up / Down only tilt when vertical looking is enabled; otherwise let the page scroll.
    if (step && (step[1] === 0 || maxPitch > 0)) {
      e.preventDefault();
      api.current?.rotateBy(step[0], step[1]);
      return;
    }
    // Enter / Space on the stage itself activates the card in the centre.
    if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
      e.preventDefault();
      const s = state.current;
      let best = -1;
      let bestTheta = Infinity;
      cards.forEach(({ slot }, i) => {
        const t = angleFromCentre(slot.x, slot.y, slot.z, s.yaw, s.pitch);
        if (t < bestTheta) {
          bestTheta = t;
          best = i;
        }
      });
      if (best >= 0) cardEls.current[best]?.click();
    }
  };

  const onCardClick = (i: number) => {
    const c = cfg.current;
    const card = c.cards[i];
    if (!card) return;
    c.onItemClick?.(card.item, card.itemIndex);
    if (c.focusOnClick) api.current?.focusCard(i);
  };

  /* ---------------- Render ---------------- */

  const px = (v: number) => `${round(v, 2)}px`;
  const rootStyle = {
    // Radius and perspective are given for a 1000px-wide stage and scale with
    // the stage width (container query units, ×0.5 – ×1.6). Cards are sized
    // in cqw too, so the composition looks the same on every screen. Resolved
    // in CSS → correct on the very first paint, no measuring needed.
    "--ms-p": `clamp(${px(perspective * 0.5)}, ${round(perspective * 0.1, 3)}cqw, ${px(perspective * 1.6)})`,
    "--ms-r": `clamp(${px(radius * 0.5)}, ${round(radius * 0.1, 3)}cqw, ${px(radius * 1.6)})`,
    "--ms-card": cardWidth === undefined ? "clamp(140px, 22cqw, 320px)" : typeof cardWidth === "number" ? `${cardWidth}px` : cardWidth,
    touchAction: lockScroll ? "none" : "pan-y",
    ...style,
  } as React.CSSProperties;

  const maskStyle: React.CSSProperties | undefined = edgeFade
    ? {
        maskImage: EDGE_MASK,
        WebkitMaskImage: EDGE_MASK,
        maskComposite: "intersect",
        WebkitMaskComposite: "source-in",
      }
    : undefined;

  return (
    <section
      ref={rootRef}
      id={id}
      role="region"
      aria-roledescription="3D gallery"
      aria-label={ariaLabel}
      tabIndex={0}
      onKeyDown={onKeyDown}
      className={cn(
        "relative isolate h-[min(80vh,720px)] w-full cursor-grab select-none overflow-hidden outline-none [container-type:inline-size] [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none]",
        "bg-[#F8F7F4] dark:bg-neutral-950",
        "data-[dragging=true]:cursor-grabbing",
        "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-900/25 dark:focus-visible:ring-white/30",
        className
      )}
      style={rootStyle}
    >
      <p ref={hintRef} className="sr-only">
        Drag or use arrow keys to explore. Press Enter to open the item in the centre.
      </p>

      {/* Edge fade lives on its own layer so it never interferes with the 3D context below. */}
      <div className="pointer-events-none absolute inset-0" style={maskStyle}>
        <div className="absolute inset-0" style={{ perspective: "var(--ms-p)" }}>
          <div
            ref={worldRef}
            className="absolute left-1/2 top-1/2 h-0 w-0 will-change-transform [transform-style:preserve-3d]"
            style={{ transform: `translateZ(var(--ms-p)) rotateX(0deg) rotateY(${round(initialYaw, 3)}deg)` }}
          >
            {cards.map((card, i) => {
              const { slot, item, itemIndex, clone } = card;
              // Static first paint (SSR): depth cues for the initial camera.
              const theta = angleFromCentre(slot.x, slot.y, slot.z, initialYaw, 0);
              const cue = depthCue(theta);
              const Tag = item.href ? "a" : "div";
              return (
                <Tag
                  key={`${item.id}-${i}`}
                  ref={(el: HTMLElement | null) => {
                    cardEls.current[i] = el;
                  }}
                  {...(item.href ? { href: item.href, draggable: false, tabIndex: clone || cue.hidden ? -1 : 0 } : {})}
                  data-media-sphere-card=""
                  aria-hidden={clone || cue.hidden ? true : undefined}
                  onClick={() => onCardClick(i)}
                  onFocus={(e: React.FocusEvent<HTMLElement>) => {
                    // Keyboard users tabbing through links get the card turned into view.
                    if (e.currentTarget.matches(":focus-visible")) api.current?.focusCard(i);
                  }}
                  className={cn(
                    "group/card pointer-events-auto absolute left-0 top-0 block aspect-[16/10] w-[var(--ms-card)] rounded-lg",
                    "shadow-[0_8px_30px_rgba(0,0,0,0.08)] [backface-visibility:hidden] [-webkit-backface-visibility:hidden]",
                    "outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F8F7F4] dark:focus-visible:ring-white dark:focus-visible:ring-offset-neutral-950",
                    cardClassName
                  )}
                  style={{
                    transform: `translate(-50%, -50%) rotateY(${slot.lon}deg) rotateX(${slot.lat}deg) translateZ(calc(var(--ms-r) * -1))`,
                    filter: filterFor(cue.blurT, cue.fadeT, maxBlur),
                    opacity: opacityFor(cue.fadeT, minOpacity),
                    visibility: cue.hidden ? "hidden" : undefined,
                  }}
                >
                  <div className="relative isolate h-full w-full overflow-hidden rounded-[inherit] bg-neutral-200/70 dark:bg-neutral-800">
                    {renderItem ? renderItem(item, itemIndex) : <SphereMedia item={item} />}
                  </div>
                </Tag>
              );
            })}
          </div>
        </div>
      </div>

      {children && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center [&_a]:pointer-events-auto [&_button]:pointer-events-auto [&_input]:pointer-events-auto">
          {children}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Default card content                                               */
/* ------------------------------------------------------------------ */

const mediaClass =
  "pointer-events-none h-full w-full object-cover transition-transform duration-700 ease-out group-hover/card:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover/card:scale-100";

function SphereMedia({ item }: { item: SphereItem }) {
  if (item.type === "video") {
    return (
      <video
        data-media-sphere-video=""
        src={item.src}
        poster={item.poster}
        aria-label={item.alt}
        muted
        loop
        playsInline
        preload="none"
        disablePictureInPicture
        className={mediaClass}
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.src} alt={item.alt} loading="lazy" decoding="async" draggable={false} className={mediaClass} />
  );
}

export default MediaSphere;
