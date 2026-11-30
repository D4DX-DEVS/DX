/**
 * A showcase stage: the project's cover taken apart into flat pictures ("plates") and the device screens that sit
 * between them, so a video can keep the cover's design still while the screens move: a website scrolls in its
 * browser window and on its phone, an app's centre phone steps through its screens. The server builds a stage
 * when it makes a cover from a project's links; the admin's browser plays it into a video. Pure, so it can be
 * tested without a browser.
 */

/** The stage is drawn at the cover's size; the video scales it down. */
export const STAGE_WIDTH = 1600;
export const STAGE_HEIGHT = 1200;

/** Where a screen sits on the stage, with its corner radii: top left, top right, bottom right, bottom left. */
export interface StageRect {
  x: number;
  y: number;
  w: number;
  h: number;
  radii: [number, number, number, number];
}

/**
 * One layer of a stage, bottom first. `float` is how far (in stage pixels) the layer bobs up and down over the
 * loop, so a window and a phone can drift against each other; layers that belong together share a value.
 * P is the picture: bytes on the server, a URL once stored.
 */
export type StageLayer<P = string> =
  | { kind: "plate"; picture: P; float: number }
  /** A tall page shown through `rect`, scrolling down and back; `delay` (seconds) staggers two screens. */
  | { kind: "scroll"; picture: P; rect: StageRect; float: number; delay: number }
  /** Screens shown one after another in `rect`, each sliding up into place. */
  | { kind: "cycle"; pictures: P[]; rect: StageRect; float: number };

export interface ReelStage<P = string> {
  layers: StageLayer<P>[];
  /** Length of the loop. */
  seconds: number;
  /** Seconds each screen of a cycle stays, slide included. */
  hold: number;
}

/** A website's scroll loop. */
export const SCROLL_SECONDS = 12;
/** An app's screens, each this long. */
export const CYCLE_HOLD = 2.4;
/** Seconds a cycle screen takes to slide in. */
export const CYCLE_SLIDE = 0.75;
/** At most this many screens step through an app's phone. */
export const MAX_CYCLE = 8;

export function cycleSeconds(screens: number, hold = CYCLE_HOLD): number {
  return Math.max(1, Math.min(screens, MAX_CYCLE)) * hold;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Smooth start and stop, as a page scrolled by a trackpad. */
const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const wrap = (t: number, period: number) => ((t % period) + period) % period;

/**
 * The scroll path as [share of the loop, which stop]: rest at the top, glide down about a screen, rest, glide
 * another, rest. Then the top of the page fades back in over it (see scrollAt), so the loop meets itself without
 * a fast scroll back up.
 */
const SCROLL_KEYS: [number, number][] = [
  [0, 0],
  [0.1, 0],
  [0.32, 1],
  [0.46, 1],
  [0.68, 2],
  [1, 2],
];
/** When the top of the page fades back in, as shares of the loop. */
const RETURN_FROM = 0.84;
const RETURN_TO = 0.97;

export interface ScrollFrame {
  /** How far down (in stage pixels) the page is. */
  y: number;
  /** How far the top of the page has faded back in over it, 0 to 1. */
  back: number;
}

/**
 * Where a scrolling page is at `time`. `view` is the height of its window and `room` how far the page can scroll
 * at most; each stop is about one window further down, never past the end.
 */
export function scrollAt(time: number, seconds: number, delay: number, view: number, room: number): ScrollFrame {
  if (room <= 0) return { y: 0, back: 0 };
  const stops = [0, Math.min(room, view * 0.9), Math.min(room, view * 1.9)];
  const k = wrap(time - delay, seconds) / seconds;
  if (k >= RETURN_TO) return { y: 0, back: 0 };
  const back = easeInOut(clamp01((k - RETURN_FROM) / (RETURN_TO - RETURN_FROM)));
  for (let i = 1; i < SCROLL_KEYS.length; i++) {
    const [t1, s1] = SCROLL_KEYS[i]!;
    const [t0, s0] = SCROLL_KEYS[i - 1]!;
    if (k <= t1) return { y: lerp(stops[s0]!, stops[s1]!, easeInOut(clamp01((k - t0) / (t1 - t0)))), back };
  }
  return { y: stops[2]!, back };
}

export interface CycleFrame {
  /** The screen in place. */
  current: number;
  /** The screen sliding in over it, or null. */
  next: number | null;
  /** How far the next screen has slid in, 0 to 1. */
  progress: number;
}

/** Which app screen shows at `time`: each holds, then the next slides up over its last `slide` seconds; the last gives way to the first. */
export function cycleAt(time: number, screens: number, hold = CYCLE_HOLD, slide = CYCLE_SLIDE): CycleFrame {
  const n = Math.max(1, Math.min(screens, MAX_CYCLE));
  const t = wrap(time, n * hold);
  const current = Math.min(n - 1, Math.floor(t / hold));
  const age = t - current * hold;
  if (n < 2 || age < hold - slide) return { current, next: null, progress: 0 };
  return { current, next: (current + 1) % n, progress: easeInOut(clamp01((age - (hold - slide)) / slide)) };
}

/** A slow push in and back out over the loop, so the still parts of the cover breathe a little. */
export function cameraAt(time: number, seconds: number, depth = 0.035): number {
  return 1 + (depth * (1 - Math.cos((2 * Math.PI * wrap(time, seconds)) / seconds))) / 2;
}

/** How far a layer has bobbed at `time`; whole waves over the loop, so it meets itself. */
export function floatAt(time: number, seconds: number, amount: number): number {
  return amount * Math.sin((2 * Math.PI * wrap(time, seconds)) / seconds);
}
