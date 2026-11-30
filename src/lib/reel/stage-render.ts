/**
 * Plays a showcase stage (see stage.ts) into a looping MP4 in the admin's browser: the cover's plates stay put
 * while the screens between them move. A website scrolls through its page in the browser window and on the phone,
 * an app's centre phone steps through its screens, and the whole picture breathes with a slow push in and out.
 * Browser only.
 */

import { FPS, REEL_HEIGHT, REEL_WIDTH, ReelError, canMakeReels, encodeVideo, loadPicture } from "./render";
import { CYCLE_SLIDE, STAGE_HEIGHT, STAGE_WIDTH, cameraAt, cycleAt, floatAt, scrollAt, type ReelStage, type StageRect } from "./stage";

type Loaded =
  | { kind: "plate"; picture: ImageBitmap; float: number }
  | { kind: "scroll"; picture: ImageBitmap; rect: StageRect; float: number; delay: number }
  | { kind: "cycle"; pictures: ImageBitmap[]; rect: StageRect; float: number };

function clip(ctx: CanvasRenderingContext2D, r: StageRect, dy: number): void {
  ctx.beginPath();
  ctx.roundRect(r.x, r.y + dy, r.w, r.h, r.radii);
  ctx.clip();
}

/** Draws a picture as wide as its place, `offset` pixels scrolled down; a picture shorter than its place covers it instead. */
function drawFitted(ctx: CanvasRenderingContext2D, picture: ImageBitmap, r: StageRect, top: number, offset: number): void {
  const scale = Math.max(r.w / picture.width, r.h / picture.height);
  const w = picture.width * scale;
  ctx.drawImage(picture, r.x + (r.w - w) / 2, top - offset, w, picture.height * scale);
}

function drawLayer(ctx: CanvasRenderingContext2D, layer: Loaded, time: number, stage: ReelStage): void {
  const dy = floatAt(time, stage.seconds, layer.float);
  if (layer.kind === "plate") {
    ctx.drawImage(layer.picture, 0, dy, STAGE_WIDTH, STAGE_HEIGHT);
    return;
  }
  const r = layer.rect;
  ctx.save();
  clip(ctx, r, dy);
  ctx.fillStyle = "#fff";
  ctx.fillRect(r.x, r.y + dy, r.w, r.h);
  if (layer.kind === "scroll") {
    const p = layer.picture;
    const room = Math.max(0, (p.height * r.w) / p.width - r.h);
    const f = scrollAt(time, stage.seconds, layer.delay, r.h, room);
    drawFitted(ctx, p, r, r.y + dy, f.y);
    if (f.back > 0) {
      ctx.globalAlpha = f.back;
      drawFitted(ctx, p, r, r.y + dy, 0);
    }
  } else {
    const f = cycleAt(time, layer.pictures.length, stage.hold, CYCLE_SLIDE);
    // The screen in place drifts up a little and dims as the next one slides up over it, like a page change.
    const lift = f.next === null ? 0 : f.progress * r.h * 0.25;
    drawFitted(ctx, layer.pictures[f.current]!, r, r.y + dy - lift, 0);
    if (f.next !== null) {
      ctx.fillStyle = `rgb(0 0 0 / ${0.35 * f.progress})`;
      ctx.fillRect(r.x, r.y + dy, r.w, r.h);
      drawFitted(ctx, layer.pictures[f.next]!, r, r.y + dy + r.h * (1 - f.progress), 0);
    }
  }
  ctx.restore();
}

export interface MakeShowcaseOptions {
  stage: ReelStage;
  onProgress?: (share: number) => void;
  signal?: AbortSignal;
}

/** Plays the stage into a looping MP4 at the reel's size. */
export async function makeShowcase({ stage, onProgress, signal }: MakeShowcaseOptions): Promise<Blob> {
  if (!canMakeReels()) throw new ReelError("This browser cannot make videos. Use a recent Chrome or Edge, or upload a video instead.");
  const loaded: Loaded[] = await Promise.all(
    stage.layers.map(async (l): Promise<Loaded> => {
      if (l.kind === "cycle") return { ...l, pictures: await Promise.all(l.pictures.map((u) => loadPicture(u, signal))) };
      return { ...l, picture: await loadPicture(l.picture, signal) };
    }),
  );
  const canvas = document.createElement("canvas");
  canvas.width = REEL_WIDTH;
  canvas.height = REEL_HEIGHT;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  ctx.imageSmoothingQuality = "high";
  const fit = REEL_WIDTH / STAGE_WIDTH;
  try {
    return await encodeVideo({
      frames: Math.round(stage.seconds * FPS),
      seconds: stage.seconds,
      canvas,
      signal,
      onProgress,
      draw: (time) => {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, REEL_WIDTH, REEL_HEIGHT);
        const zoom = cameraAt(time, stage.seconds) * fit;
        ctx.setTransform(zoom, 0, 0, zoom, REEL_WIDTH / 2 - (STAGE_WIDTH / 2) * zoom, REEL_HEIGHT / 2 - (STAGE_HEIGHT / 2) * zoom);
        for (const layer of loaded) drawLayer(ctx, layer, time, stage);
      },
    });
  } finally {
    for (const l of loaded) {
      if (l.kind === "cycle") l.pictures.forEach((p) => p.close());
      else l.picture.close();
    }
  }
}
