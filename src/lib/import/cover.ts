import "server-only";
import sharp, { type OverlayOptions } from "sharp";
import {
  CYCLE_HOLD,
  MAX_CYCLE,
  SCROLL_SECONDS,
  STAGE_HEIGHT as H,
  STAGE_WIDTH as W,
  cycleSeconds,
  type ReelStage,
  type StageLayer,
  type StageRect,
} from "@/lib/reel/stage";
import { FALLBACK, accentOf, isCutOut, type RGB } from "./accent";

const FONT = "Inter, Arial, Helvetica, sans-serif";

function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function shade(rgb: RGB, by: number): string {
  const [r, g, b] = rgb.map((v) => Math.max(0, Math.min(255, Math.round(v * by))));
  return `rgb(${r},${g},${b})`;
}

const svg = (w: number, h: number, body: string) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${body}</svg>`);

/** An SVG path for a rectangle with its own radius at each corner (top left, top right, bottom right, bottom left). */
function roundedPath(w: number, h: number, [tl, tr, br, bl]: StageRect["radii"]): string {
  return (
    `M${tl},0 H${w - tr} A${tr},${tr} 0 0 1 ${w},${tr} V${h - br} A${br},${br} 0 0 1 ${w - br},${h} ` +
    `H${bl} A${bl},${bl} 0 0 1 0,${h - bl} V${tl} A${tl},${tl} 0 0 1 ${tl},0 Z`
  );
}

const all = (r: number): StageRect["radii"] => [r, r, r, r];

/**
 * A screen's picture fitted to its place: as wide as the place and cut from the top, the way the video shows its
 * first frame, with the place's rounded corners.
 */
async function screenPicture(shot: Buffer, rect: StageRect): Promise<Buffer> {
  return sharp(shot, { limitInputPixels: false })
    .resize(rect.w, rect.h, { fit: "cover", position: "top" })
    .composite([{ input: svg(rect.w, rect.h, `<path d="${roundedPath(rect.w, rect.h, rect.radii)}" fill="#fff"/>`), blend: "dest-in" }])
    .png()
    .toBuffer();
}

/** A soft drop shadow for a rounded box, with room around it for the blur. */
async function shadowOf(w: number, h: number, radius: number, blur: number, opacity: number): Promise<{ input: Buffer; pad: number }> {
  const pad = blur * 3;
  const input = await sharp(svg(w + pad * 2, h + pad * 2, `<rect x="${pad}" y="${pad}" width="${w}" height="${h}" rx="${radius}" fill="rgba(0,0,0,${opacity})"/>`))
    .blur(blur)
    .png()
    .toBuffer();
  return { input, pad };
}

interface Device {
  input: Buffer;
  width: number;
  height: number;
  /** Where the body's top left corner is inside the picture (the picture has room for the shadow around it). */
  body: { x: number; y: number; w: number; h: number };
  /** The screen, inside the picture. Only for an unturned phone. */
  screen: StageRect;
}

const SHADOW = { blur: 26, drop: 28, opacity: 0.55 };

/**
 * A phone at the given height: a dark body with a thin bright rim and its drop shadow, the screen filled with
 * `shot` (or left black for the video to fill), optionally turned by `turn` degrees. `ratio` is the screen's
 * width over its height.
 */
async function phone(shot: Buffer | null, height: number, ratio: number, turn = 0): Promise<Device> {
  const bezel = Math.round(height * 0.019);
  const innerH = height - bezel * 2;
  const innerW = Math.round(innerH * ratio);
  const radius = Math.round(innerW * 0.12);
  const w = innerW + bezel * 2;
  const shadow = await shadowOf(w, height, radius + bezel, SHADOW.blur, SHADOW.opacity);
  const pad = shadow.pad;
  const screen: StageRect = { x: pad + bezel, y: pad + bezel, w: innerW, h: innerH, radii: all(radius) };
  const body = svg(
    w,
    height,
    `<rect x="1.5" y="1.5" width="${w - 3}" height="${height - 3}" rx="${radius + bezel - 1.5}" fill="#0b0d13" stroke="rgba(255,255,255,0.26)" stroke-width="3"/>` +
      `<rect x="5" y="5" width="${w - 10}" height="${height - 10}" rx="${radius + bezel - 5}" fill="none" stroke="rgba(255,255,255,0.07)" stroke-width="2"/>` +
      `<rect x="${bezel}" y="${bezel}" width="${innerW}" height="${innerH}" rx="${radius}" fill="#000"/>`,
  );
  const layers: OverlayOptions[] = [
    { input: shadow.input, left: 0, top: SHADOW.drop },
    { input: body, left: pad, top: pad },
  ];
  if (shot) layers.push({ input: await screenPicture(shot, { ...screen, x: 0, y: 0 }), left: screen.x, top: screen.y });
  const size = { width: w + pad * 2, height: height + pad * 2 + SHADOW.drop };
  let input = await sharp({ create: { ...size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers)
    .png()
    .toBuffer();
  if (turn) {
    input = await sharp(input).rotate(turn, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    const m = await sharp(input).metadata();
    size.width = m.width ?? size.width;
    size.height = m.height ?? size.height;
  }
  return { input, ...size, body: { x: pad, y: pad, w, h: height }, screen };
}

async function ratioOf(shot: Buffer, fallback: number): Promise<number> {
  const m = await sharp(shot, { limitInputPixels: false }).metadata();
  const r = m.width && m.height ? m.width / m.height : fallback;
  // A long page is shown a phone screen at a time.
  return Math.max(0.4, Math.min(0.6, r));
}

/** The ground: the project's colour, darkened into a diagonal gradient with a soft light and darker edges. */
function ground(base: RGB, site: boolean): Buffer {
  const [top, bottom] = site ? [0.5, 0.17] : [0.62, 0.28];
  const glow = site ? `cx="0.3" cy="0.12" r="0.8"` : `cx="0.7" cy="0.35" r="0.6"`;
  return svg(
    W,
    H,
    `<defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${shade(base, top)}"/><stop offset="1" stop-color="${shade(base, bottom)}"/></linearGradient>
      <radialGradient id="r" ${glow}><stop offset="0" stop-color="#fff" stop-opacity="${site ? 0.16 : 0.22}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      <radialGradient id="v" cx="0.5" cy="0.5" r="0.75"><stop offset="0.6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.3"/></radialGradient>
    </defs>
    <rect width="${W}" height="${H}" fill="url(#g)"/><rect width="${W}" height="${H}" fill="url(#r)"/><rect width="${W}" height="${H}" fill="url(#v)"/>`,
  );
}

/**
 * The parts of a stage in drawing order: pictures placed on the stage, which become plates (one per run that
 * floats together), and the screens between them.
 */
type Part = { kind: "overlay"; overlay: OverlayOptions; float: number } | { kind: "screen"; layer: StageLayer<Buffer> };

async function plateOf(overlays: OverlayOptions[]): Promise<Buffer> {
  return sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(overlays)
    .png()
    .toBuffer();
}

async function toLayers(parts: Part[]): Promise<StageLayer<Buffer>[]> {
  const layers: StageLayer<Buffer>[] = [];
  let run: OverlayOptions[] = [];
  let runFloat = 0;
  const flush = async () => {
    if (run.length) layers.push({ kind: "plate", picture: await plateOf(run), float: runFloat });
    run = [];
  };
  for (const p of parts) {
    if (p.kind === "screen") {
      await flush();
      layers.push(p.layer);
      continue;
    }
    if (run.length && p.float !== runFloat) await flush();
    runFloat = p.float;
    run.push(p.overlay);
  }
  await flush();
  return layers;
}

/** The still cover: every plate with each screen's first frame. */
async function coverOf(layers: StageLayer<Buffer>[]): Promise<Buffer> {
  const overlays: OverlayOptions[] = [];
  for (const l of layers) {
    if (l.kind === "plate") overlays.push({ input: l.picture, left: 0, top: 0 });
    else {
      const first = l.kind === "scroll" ? l.picture : l.pictures[0];
      if (first) overlays.push({ input: await screenPicture(first, l.rect), left: l.rect.x, top: l.rect.y });
    }
  }
  return sharp({ create: { width: W, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } } })
    .composite(overlays)
    .flatten()
    .png()
    .toBuffer();
}

/** A browser window's frame: dark chrome, the three lights and the address in a pill; the page area is left for the screen. */
function windowChrome(w: number, h: number, bar: number, domain: string): Buffer {
  const pillW = Math.min(480, Math.round(w * 0.42));
  const pillX = Math.round((w - pillW) / 2);
  return svg(
    w,
    h,
    `<rect x="0.75" y="0.75" width="${w - 1.5}" height="${h - 1.5}" rx="20" fill="#11141c" stroke="rgba(255,255,255,0.16)" stroke-width="1.5"/>` +
      `<path d="${roundedPath(w, bar, [20, 20, 0, 0])}" fill="#222735"/>` +
      `<circle cx="34" cy="${bar / 2}" r="8" fill="#ff5f57"/><circle cx="60" cy="${bar / 2}" r="8" fill="#febc2e"/><circle cx="86" cy="${bar / 2}" r="8" fill="#28c840"/>` +
      (domain
        ? `<rect x="${pillX}" y="${bar / 2 - 17}" width="${pillW}" height="34" rx="17" fill="rgba(255,255,255,0.08)"/>` +
          `<text x="${w / 2}" y="${bar / 2 + 6}" font-family="${FONT}" font-size="18" font-weight="600" fill="#e4e7ee" text-anchor="middle">${esc(domain)}</text>`
        : ""),
  );
}

/** A website: a large browser window on the left and, when there is one, the page on a phone over its right edge. */
async function siteParts(base: RGB, desktop: Buffer, desktopLong: Buffer | null, mobile: Buffer | null, mobileLong: Buffer | null, domain: string): Promise<Part[]> {
  const parts: Part[] = [{ kind: "overlay", overlay: { input: ground(base, true), left: 0, top: 0 }, float: 0 }];
  const win = mobile ? { x: 95, y: 245, w: 1100, h: 710 } : { x: 170, y: 190, w: 1260, h: 820 };
  const bar = 54;
  const winFloat = mobile ? -5 : 6;
  const shadow = await shadowOf(win.w, win.h, 20, 30, 0.55);
  parts.push({ kind: "overlay", overlay: { input: shadow.input, left: win.x - shadow.pad, top: win.y - shadow.pad + 32 }, float: winFloat });
  parts.push({ kind: "overlay", overlay: { input: windowChrome(win.w, win.h, bar, domain), left: win.x, top: win.y }, float: winFloat });
  parts.push({
    kind: "screen",
    layer: {
      kind: "scroll",
      picture: desktopLong ?? desktop,
      rect: { x: win.x, y: win.y + bar, w: win.w, h: win.h - bar, radii: [0, 0, 19, 19] },
      float: winFloat,
      delay: 0,
    },
  });
  if (mobile) {
    const handset = await phone(null, 700, 390 / 844);
    const left = 1165 - handset.body.x;
    const top = 265 - handset.body.y;
    parts.push({ kind: "overlay", overlay: { input: handset.input, left, top }, float: 7 });
    parts.push({
      kind: "screen",
      layer: {
        kind: "scroll",
        picture: mobileLong ?? mobile,
        rect: { ...handset.screen, x: left + handset.screen.x, y: top + handset.screen.y },
        float: 7,
        delay: 0.7,
      },
    });
  }
  return parts;
}

/** The icon on a rounded tile and the platform chips under it, on the left of an app's cover. */
async function brandParts(icon: Buffer | null, chips: string[]): Promise<Part[]> {
  const parts: Part[] = [];
  if (icon) {
    const size = 280;
    const rounded = svg(size, size, `<rect width="${size}" height="${size}" rx="64" fill="#fff"/>`);
    // A cut-out mark (a bolt, a logo with no background) sits on a white tile, as an app icon would.
    const tile = await isCutOut(icon).catch(() => false);
    const inner = tile ? Math.round(size * 0.66) : size;
    const art = await sharp(icon)
      .resize(inner, inner, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png()
      .toBuffer();
    const iconImg = await sharp({
      create: { width: size, height: size, channels: 4, background: tile ? { r: 255, g: 255, b: 255, alpha: 1 } : { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([
        { input: art, left: Math.round((size - inner) / 2), top: Math.round((size - inner) / 2) },
        { input: rounded, blend: "dest-in" },
      ])
      .png()
      .toBuffer();
    const shadow = await shadowOf(size, size, 64, 22, 0.35);
    parts.push({ kind: "overlay", overlay: { input: shadow.input, left: 130 - shadow.pad, top: 400 - shadow.pad + 20 }, float: 0 });
    parts.push({ kind: "overlay", overlay: { input: iconImg, left: 130, top: 400 }, float: 0 });
  }
  if (chips.length) {
    const label = svg(
      560,
      60,
      chips
        .map(
          (c, i) =>
            `<g transform="translate(${i * 150},0)"><rect x="1" y="1" width="134" height="48" rx="24" fill="rgba(255,255,255,0.14)" stroke="rgba(255,255,255,0.3)"/><text x="68" y="32" font-family="${FONT}" font-size="22" font-weight="700" fill="#fff" text-anchor="middle">${esc(c)}</text></g>`,
        )
        .join(""),
    );
    parts.push({ kind: "overlay", overlay: { input: label, left: 130, top: 720 }, float: 0 });
  }
  return parts;
}

/** An app: three phones on the right, turned out at the sides, the centre one stepping through every screen in the video. */
async function appParts(base: RGB, shots: Buffer[], icon: Buffer | null, chips: string[]): Promise<Part[]> {
  const parts: Part[] = [{ kind: "overlay", overlay: { input: ground(base, false), left: 0, top: 0 }, float: 0 }, ...(await brandParts(icon, chips))];
  const ratio = await ratioOf(shots[0]!, 9 / 19.5);
  const cx = 1050;
  const centreH = 1000;
  const centreW = Math.round((centreH - 2 * Math.round(centreH * 0.019)) * ratio) + 2 * Math.round(centreH * 0.019);
  for (const [i, turn] of [
    [1, -8],
    [2, 8],
  ] as const) {
    const shot = shots[i];
    if (!shot) continue;
    const side = await phone(shot, 820, ratio, turn);
    const sideW = side.body.w;
    const centreX = turn < 0 ? cx - centreW / 2 - sideW * 0.12 : cx + centreW / 2 + sideW * 0.12;
    parts.push({ kind: "overlay", overlay: { input: side.input, left: Math.round(centreX - side.width / 2), top: Math.round(H / 2 - side.height / 2 + 50) }, float: 0 });
  }
  const centre = await phone(null, centreH, ratio);
  const left = Math.round(cx - centre.body.w / 2 - centre.body.x);
  const top = Math.round(H / 2 - centreH / 2 - centre.body.y);
  parts.push({ kind: "overlay", overlay: { input: centre.input, left, top }, float: 6 });
  parts.push({
    kind: "screen",
    layer: {
      kind: "cycle",
      pictures: shots.slice(0, MAX_CYCLE),
      rect: { ...centre.screen, x: left + centre.screen.x, y: top + centre.screen.y },
      float: 6,
    },
  });
  return parts;
}

interface CoverOptions {
  icon: Buffer | null;
  /** Phone screens for an app, or the first screen of a website on a laptop. */
  shots: Buffer[];
  /** True when the shots are phone screens. */
  phone: boolean;
  chips: string[];
  /** A website's first screen on a phone, shown beside its browser window. */
  mobile?: Buffer | null;
  /** A website's page further down, on a laptop and on a phone, for the video to scroll through. */
  long?: { desktop: Buffer | null; mobile: Buffer | null };
  /** The site's address, shown in the browser window's bar. */
  domain?: string;
}

export interface BuiltCover {
  /** The 4:3 cover picture. */
  cover: Buffer;
  /** The same cover taken apart, for the showcase video. */
  stage: ReelStage<Buffer>;
}

/**
 * A designed 4:3 cover for a project, built from what its pages give us, and the stage the showcase video plays
 * on. An app: its colour as the ground, its icon and platforms on the left, three phones on the right. A website:
 * a browser window and a phone on its brand colour, the way the hand-made website covers are laid out.
 */
export async function buildCover({ icon, shots, phone: isPhone, chips, mobile, long, domain = "" }: CoverOptions): Promise<BuiltCover> {
  if (shots.length === 0) throw new Error("A cover needs at least one screen.");
  const base = await accentOf(icon, isPhone ? null : shots[0]!).catch(() => FALLBACK);
  const parts = isPhone
    ? await appParts(base, shots, icon, chips)
    : await siteParts(base, shots[0]!, long?.desktop ?? null, mobile ?? null, long?.mobile ?? null, domain);
  const layers = await toLayers(parts);
  const cycle = layers.find((l) => l.kind === "cycle");
  const seconds = cycle && cycle.kind === "cycle" ? cycleSeconds(cycle.pictures.length) : SCROLL_SECONDS;
  return { cover: await coverOf(layers), stage: { layers, seconds, hold: CYCLE_HOLD } };
}
