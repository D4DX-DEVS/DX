/**
 * The timeline of a made preview video: which screen shows at a given moment, how far it has faded in, and
 * where its picture sits. The same seven motions the home page cards play (see .work-reel in globals.css),
 * so a made video looks like the card it replaces. Pure, so it can be tested without a browser.
 */

export const REEL_MOTIONS = ["push", "slide", "rise", "zoom", "flip", "drift", "tilt"] as const;
export type ReelMotion = (typeof REEL_MOTIONS)[number];

export const REEL_MOTION_LABELS: Record<ReelMotion, string> = {
  push: "Slow push in",
  slide: "Slide from the right",
  rise: "Rise from below",
  zoom: "Zoom out",
  flip: "Turn in",
  drift: "Drift",
  tilt: "Tilt in",
};

/** Where a picture sits: shift as a share of the frame, scale, turn in radians and a squeeze for the 3D turn. */
export interface Pose {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  squeeze: number;
}

interface Motion {
  from: Pose;
  to: Pose;
  /** Seconds the move takes; long ones run through the whole hold. */
  move: number;
}

const still = (scale: number): Pose => ({ x: 0, y: 0, scale, rotate: 0, squeeze: 1 });
const deg = (d: number) => (d * Math.PI) / 180;

const MOTIONS: Record<ReelMotion, Motion> = {
  push: { from: still(1), to: still(1.08), move: 5.2 },
  slide: { from: { ...still(1.02), x: 0.16 }, to: still(1.06), move: 1.3 },
  rise: { from: { ...still(0.95), y: 0.18 }, to: still(1.02), move: 1.2 },
  zoom: { from: still(1.28), to: still(1), move: 4.2 },
  // A turn about the vertical axis, drawn as a horizontal squeeze (cos 60deg = 0.5).
  flip: { from: { ...still(0.9), squeeze: 0.5 }, to: still(1.03), move: 1.5 },
  drift: { from: { ...still(1.1), x: -0.05, y: 0.04 }, to: { ...still(1.14), x: 0.04, y: -0.03 }, move: 5.2 },
  tilt: { from: { ...still(0.9), rotate: deg(-7) }, to: still(1.02), move: 1.4 },
};

export interface ReelSettings {
  /** Number of screens, at least 1. */
  screens: number;
  /** Seconds each screen stays, fade included. */
  hold: number;
  /** Seconds the next screen takes to fade in over the current one. */
  fade: number;
  fps: number;
  motion: ReelMotion;
}

export interface ReelFrame {
  /** The screen underneath. */
  current: number;
  /** Seconds since the current screen started. */
  currentAge: number;
  /** The screen fading in on top, or null when nothing is fading. */
  next: number | null;
  /** How far the next screen has faded in, 0 to 1. */
  nextAlpha: number;
}

export function totalFrames(s: ReelSettings): number {
  return Math.max(1, Math.round(s.screens * s.hold * s.fps));
}

/**
 * The frame at a time. Each screen holds for `hold` seconds and the following one fades in over its last
 * `fade` seconds. After the last screen the first fades back in, so the video loops without a jump.
 */
export function frameAt(time: number, s: ReelSettings): ReelFrame {
  const total = s.screens * s.hold;
  const t = ((time % total) + total) % total;
  const current = Math.min(s.screens - 1, Math.floor(t / s.hold));
  const currentAge = t - current * s.hold;
  const fadeStart = s.hold - s.fade;
  if (s.screens < 2 || currentAge < fadeStart) return { current, currentAge, next: null, nextAlpha: 0 };
  const nextAlpha = easeInOut(Math.min(1, (currentAge - fadeStart) / s.fade));
  return { current, currentAge, next: (current + 1) % s.screens, nextAlpha };
}

/** Where a screen's picture sits `age` seconds after it started fading in (negative while it is still fading). */
export function poseAt(age: number, s: ReelSettings): Pose {
  const m = MOTIONS[s.motion];
  // A screen starts moving as it starts to fade in, as on the cards.
  const sinceStart = age + s.fade;
  const span = Math.min(m.move, s.hold + s.fade);
  const k = easeOut(clamp01(sinceStart / span));
  return {
    x: lerp(m.from.x, m.to.x, k),
    y: lerp(m.from.y, m.to.y, k),
    scale: lerp(m.from.scale, m.to.scale, k),
    rotate: lerp(m.from.rotate, m.to.rotate, k),
    squeeze: lerp(m.from.squeeze, m.to.squeeze, k),
  };
}

/** A picture wider than this (width / height) fills the frame; narrower ones are shown as a phone. */
export const LANDSCAPE_RATIO = 1.15;

/** The size and offset that cover a box with a picture, cropping the overflow evenly. */
export function coverRect(srcW: number, srcH: number, boxW: number, boxH: number): { w: number; h: number; x: number; y: number } {
  const scale = Math.max(boxW / srcW, boxH / srcH);
  const w = srcW * scale;
  const h = srcH * scale;
  return { w, h, x: (boxW - w) / 2, y: (boxH - h) / 2 };
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const easeInOut = (k: number) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
