import "server-only";
import sharp from "sharp";

export type RGB = [number, number, number];

export const FALLBACK: [number, number, number] = [45, 80, 210];

interface Vivid {
  rgb: [number, number, number];
  /** Degrees, 0 to 360. */
  hue: number;
  /** How much of the picture is this colour, weighted by saturation. */
  weight: number;
}

/** The most common vivid colour in a picture, ignoring transparent, grey, very dark and very light pixels. */
async function vividOf(input: Buffer, crop?: { top: number; height: number }): Promise<Vivid | null> {
  let img = sharp(input);
  if (crop) {
    const m = await img.metadata();
    if (m.width && m.height) img = sharp(input).extract({ left: 0, top: Math.round(m.height * crop.top), width: m.width, height: Math.max(1, Math.round(m.height * crop.height)) });
  }
  const { data, info } = await img.resize(64, 64, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const buckets = new Map<number, { r: number; g: number; b: number; w: number; hue: number }>();
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
    if (a < 160) continue;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    if (sat < 0.3 || max < 50) continue;
    let h = 0;
    if (max === r) h = ((g - b) / (max - min) + 6) % 6;
    else if (max === g) h = (b - r) / (max - min) + 2;
    else h = (r - g) / (max - min) + 4;
    const key = Math.floor(h * 2) % 12;
    const bucket = buckets.get(key) ?? { r: 0, g: 0, b: 0, w: 0, hue: 0 };
    bucket.r += r * sat;
    bucket.g += g * sat;
    bucket.b += b * sat;
    bucket.hue += h * 60 * sat;
    bucket.w += sat;
    buckets.set(key, bucket);
  }
  const best = [...buckets.values()].sort((x, y) => y.w - x.w)[0];
  // Too few vivid pixels (a monochrome mark) to pick a colour from.
  if (!best || best.w < (64 * 64) / 340) return null;
  return { rgb: [best.r / best.w, best.g / best.w, best.b / best.w], hue: best.hue / best.w, weight: best.w };
}

/** Yellows and oranges turn brown when darkened into a ground, so they are kept for the icon, not the background. */
const muddy = (hue: number) => hue >= 15 && hue <= 75;

function lifted(rgb: [number, number, number]): [number, number, number] {
  const lift = 230 / Math.max(1, ...rgb);
  return rgb.map((v) => Math.min(255, Math.round(v * lift))) as [number, number, number];
}

/**
 * The colour for a cover's ground. The icon's own colour first, read from its visible pixels only (sharp's dominant
 * colour counts transparent pixels as black, which made black covers). When that colour is a yellow or orange,
 * which darkens to brown, the brand colour of the site's header is used instead (Zakion: yellow bolt, navy site),
 * then the brand blue. The result is brightened so the darkened gradient never sinks to black.
 */
export async function accentOf(icon: Buffer | null, page?: Buffer | null): Promise<[number, number, number]> {
  const fromIcon = icon ? await vividOf(icon).catch(() => null) : null;
  if (fromIcon && !muddy(fromIcon.hue)) return lifted(fromIcon.rgb);
  const fromPage = page ? await vividOf(page, { top: 0, height: 0.14 }).catch(() => null) : null;
  if (fromPage && !muddy(fromPage.hue)) return lifted(fromPage.rgb);
  return FALLBACK;
}

/** Whether an icon has see-through parts, so it needs a tile behind it to read as an app icon. */
export async function isCutOut(icon: Buffer): Promise<boolean> {
  const { channels, isOpaque } = await sharp(icon).stats();
  return channels.length === 4 && !isOpaque;
}

