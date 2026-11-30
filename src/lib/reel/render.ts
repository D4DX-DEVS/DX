/**
 * Makes a looping preview video from a project's screens, in the admin's browser: each screen is drawn on a
 * canvas the way the home page card shows it (a landscape picture fills the frame, a phone screen stands over
 * a blurred copy of itself), moved with the chosen motion, and encoded to an H.264 MP4 with WebCodecs.
 * Browser only.
 */

import { LANDSCAPE_RATIO, coverRect, frameAt, poseAt, totalFrames, type Pose, type ReelSettings } from "./plan";

/** The size of the hand-made card videos: plenty for a card, and a fraction of the bytes of a larger frame. */
export const REEL_WIDTH = 960;
export const REEL_HEIGHT = 720;
export const FPS = 30;
/**
 * Bits per second. These videos autoplay on the home and work page cards, so they are kept light, like the
 * hand-made ones (about 1.2 Mbps): 2.5 Mbps keeps scrolling text and fades clean at this size, about 4 MB for
 * a 12 second loop. Never above what fits the 25 MB upload limit.
 */
const MAX_BITRATE = 2_500_000;
const MIN_BITRATE = 1_200_000;
const TARGET_BYTES = 20 * 1024 * 1024;
export function bitrateFor(seconds: number): number {
  return Math.max(MIN_BITRATE, Math.min(MAX_BITRATE, Math.floor((TARGET_BYTES * 8) / Math.max(1, seconds))));
}
/** Videos are capped at 25 MB on upload; this many screens at the longest hold stays well under that. */
export const MAX_REEL_SCREENS = 12;

export interface ReelSource {
  url: string;
  width: number;
  height: number;
}

export interface MakeReelOptions {
  sources: ReelSource[];
  hold: number;
  motion: ReelSettings["motion"];
  onProgress?: (share: number) => void;
  signal?: AbortSignal;
}

export class ReelError extends Error {}

/** Whether this browser can encode the video at all (Chrome, Edge and recent Safari can). */
export function canMakeReels(): boolean {
  return typeof window !== "undefined" && "VideoEncoder" in window && "VideoFrame" in window;
}

interface Screen {
  picture: ImageBitmap;
  landscape: boolean;
  /** The blurred, darkened backdrop behind a phone screen, drawn once. */
  backdrop: HTMLCanvasElement | null;
}

/**
 * Loads a picture through the site's own image optimizer, so it comes from this origin even when media lives on
 * the R2 domain: a canvas that drew a cross-origin picture can no longer be turned into video frames. It is asked
 * for WebP or AVIF: offered nothing else, the optimizer answers in JPEG, which drops the see-through parts of a
 * showcase plate and paints them black over everything beneath.
 */
export async function loadPicture(url: string, signal?: AbortSignal): Promise<ImageBitmap> {
  const viaOptimizer = `/_next/image?url=${encodeURIComponent(url)}&w=1920&q=80`;
  for (const src of [viaOptimizer, url]) {
    try {
      const res = await fetch(src, {
        signal,
        mode: "cors",
        credentials: "same-origin",
        headers: { Accept: "image/avif,image/webp,image/png,image/*;q=0.8" },
      });
      if (res.ok) return await createImageBitmap(await res.blob());
    } catch (error: unknown) {
      if (signal?.aborted) throw error;
    }
  }
  throw new ReelError("A screen could not be loaded. Check the gallery images and try again.");
}

function makeBackdrop(picture: ImageBitmap): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = REEL_WIDTH;
  c.height = REEL_HEIGHT;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#0b1430";
  ctx.fillRect(0, 0, c.width, c.height);
  const r = coverRect(picture.width, picture.height, c.width * 1.25, c.height * 1.25);
  ctx.filter = "blur(48px)";
  ctx.globalAlpha = 0.8;
  ctx.drawImage(picture, r.x - c.width * 0.125, r.y - c.height * 0.125, r.w, r.h);
  ctx.filter = "none";
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgb(0 0 0 / 0.25)";
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

function applyPose(ctx: CanvasRenderingContext2D, pose: Pose): void {
  ctx.translate(REEL_WIDTH / 2 + pose.x * REEL_WIDTH, REEL_HEIGHT / 2 + pose.y * REEL_HEIGHT);
  ctx.rotate(pose.rotate);
  ctx.scale(pose.scale * pose.squeeze, pose.scale);
  ctx.translate(-REEL_WIDTH / 2, -REEL_HEIGHT / 2);
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawScreen(ctx: CanvasRenderingContext2D, screen: Screen, pose: Pose, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  if (screen.landscape) {
    applyPose(ctx, pose);
    const r = coverRect(screen.picture.width, screen.picture.height, REEL_WIDTH, REEL_HEIGHT);
    ctx.drawImage(screen.picture, r.x, r.y, r.w, r.h);
    ctx.restore();
    return;
  }
  // The backdrop stays still; only the phone moves, as on the cards.
  if (screen.backdrop) ctx.drawImage(screen.backdrop, 0, 0);
  applyPose(ctx, pose);
  const h = REEL_HEIGHT * 0.86;
  const w = (h * 9) / 19.5;
  const x = (REEL_WIDTH - w) / 2;
  const y = (REEL_HEIGHT - h) / 2;
  // Sizes as shares of the phone, so they hold at any frame size.
  const radius = Math.round(h * 0.041);
  ctx.save();
  ctx.shadowColor = "rgb(0 0 0 / 0.7)";
  ctx.shadowBlur = Math.round(h * 0.072);
  ctx.shadowOffsetY = Math.round(h * 0.029);
  ctx.fillStyle = "#000";
  roundedRect(ctx, x - 6, y - 6, w + 12, h + 12, radius + 6);
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundedRect(ctx, x, y, w, h, radius);
  ctx.clip();
  const r = coverRect(screen.picture.width, screen.picture.height, w, h);
  ctx.drawImage(screen.picture, x + r.x, y + r.y, r.w, r.h);
  ctx.restore();
  ctx.restore();
}

async function pickConfig(bitrate: number): Promise<{ config: VideoEncoderConfig; codec: "avc" | "vp9" }> {
  const candidates: { config: VideoEncoderConfig; codec: "avc" | "vp9" }[] = [
    { codec: "avc", config: { codec: "avc1.640028", width: REEL_WIDTH, height: REEL_HEIGHT, bitrate, framerate: FPS, latencyMode: "quality" } },
    { codec: "avc", config: { codec: "avc1.42E028", width: REEL_WIDTH, height: REEL_HEIGHT, bitrate, framerate: FPS } },
    { codec: "vp9", config: { codec: "vp09.00.40.08", width: REEL_WIDTH, height: REEL_HEIGHT, bitrate, framerate: FPS } },
  ];
  for (const c of candidates) {
    const support = await VideoEncoder.isConfigSupported(c.config).catch(() => null);
    if (support?.supported) return c;
  }
  throw new ReelError("This browser cannot make videos. Use a recent Chrome or Edge, or upload a video instead.");
}

export interface EncodeOptions {
  frames: number;
  /** Length of the video, for its bitrate. */
  seconds: number;
  /** A REEL_WIDTH by REEL_HEIGHT canvas that `draw` paints each frame on. */
  canvas: HTMLCanvasElement;
  draw: (time: number) => void;
  onProgress?: (share: number) => void;
  signal?: AbortSignal;
}

/** Draws every frame onto the canvas, encodes it at FPS and returns the finished MP4. */
export async function encodeVideo({ frames, seconds, canvas, draw, onProgress, signal }: EncodeOptions): Promise<Blob> {
  const { config, codec } = await pickConfig(bitrateFor(seconds));
  const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec, width: REEL_WIDTH, height: REEL_HEIGHT, frameRate: FPS },
    fastStart: "in-memory",
  });
  let failure: unknown = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      failure = e;
    },
  });
  encoder.configure(config);
  try {
    for (let i = 0; i < frames; i++) {
      if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
      if (failure) throw failure;
      draw(i / FPS);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1_000_000) / FPS), duration: Math.round(1_000_000 / FPS) });
      encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
      frame.close();
      // Let the encoder catch up, and keep the page responsive.
      while (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 4));
      if (i % 10 === 0) {
        onProgress?.(i / frames);
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    await encoder.flush();
    if (failure) throw failure;
    muxer.finalize();
    onProgress?.(1);
    return new Blob([muxer.target.buffer], { type: "video/mp4" });
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}

/** Draws every frame and returns the finished MP4. */
export async function makeReel({ sources, hold, motion, onProgress, signal }: MakeReelOptions): Promise<Blob> {
  if (!canMakeReels()) throw new ReelError("This browser cannot make videos. Use a recent Chrome or Edge, or upload a video instead.");
  if (sources.length === 0) throw new ReelError("Add a cover or gallery screens first, or fetch them from the links.");
  const picked = sources.slice(0, MAX_REEL_SCREENS);

  const pictures = await Promise.all(picked.map((s) => loadPicture(s.url, signal)));
  const screens: Screen[] = pictures.map((picture) => {
    const landscape = picture.width / picture.height >= LANDSCAPE_RATIO;
    return { picture, landscape, backdrop: landscape ? null : makeBackdrop(picture) };
  });

  const settings: ReelSettings = { screens: screens.length, hold, fade: Math.min(0.6, hold / 3), fps: FPS, motion };
  const frames = totalFrames(settings);
  const canvas = document.createElement("canvas");
  canvas.width = REEL_WIDTH;
  canvas.height = REEL_HEIGHT;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.imageSmoothingQuality = "high";

  try {
    return await encodeVideo({
      frames,
      seconds: screens.length * hold,
      canvas,
      signal,
      onProgress,
      draw: (time) => {
        const f = frameAt(time, settings);
        ctx.fillStyle = "#0b1430";
        ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
        drawScreen(ctx, screens[f.current]!, poseAt(f.currentAge, settings), 1);
        if (f.next !== null) {
          // The next screen's age runs from -fade (starting to fade in) to 0 (fully in, at its own start).
          drawScreen(ctx, screens[f.next]!, poseAt(f.currentAge - settings.hold, settings), f.nextAlpha);
        }
      },
    });
  } finally {
    for (const s of screens) s.picture.close();
  }
}
