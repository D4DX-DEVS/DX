import "server-only";
import sharp from "sharp";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * A website as a visitor sees it, on a laptop and on a phone: the first screen of each, and the page further
 * down (a few screens' worth from the top) for the showcase video to scroll through.
 */
export interface SiteShots {
  desktop: Buffer | null;
  mobile: Buffer | null;
  /** Further screens down the page, for the gallery. */
  sections: { desktop: Buffer[]; mobile: Buffer[] };
  desktopLong: Buffer | null;
  mobileLong: Buffer | null;
}

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
/** A full page is a tall picture; Microlink hands back its own file, often 5 to 25 MB. */
const MAX_BYTES = 40 * 1024 * 1024;

type Size = "desktop" | "mobile";

/** The CSS viewport of each size, in CSS pixels. */
const VIEWPORT: Record<Size, { width: number; height: number }> = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};
/**
 * How many screens of the page are kept for the video, the width they are stored at, and how many screens
 * further down become gallery pictures of their own.
 */
const LONG: Record<Size, { screens: number; width: number; sections: number }> = {
  desktop: { screens: 4, width: 1440, sections: 2 },
  mobile: { screens: 5, width: 780, sections: 1 },
};
/** A screen this flat (the mean spread of its colours) is an empty band of page, not worth a gallery picture. */
const FLAT = 14;
/** Time for intro animations, sliders and typed headlines to settle before the picture is taken. */
const SETTLE_MS = 3000;

/**
 * Shows what scroll-triggered reveals keep hidden until a visitor scrolls to it (AOS, WOW, Animate.css and the
 * common hand-made ones), so a full-page picture has no blank sections, and stops transitions mid-way.
 */
const REVEAL_CSS =
  "[data-aos],.aos-init,.aos-animate,.wow,.reveal,.fade-in,.fade-up,.animate__animated,[data-animate],[data-scroll]" +
  "{opacity:1!important;transform:none!important;visibility:visible!important;animation:none!important}" +
  "*,*::before,*::after{transition-duration:0s!important;transition-delay:0s!important;scroll-behavior:auto!important}" +
  // Chat bubbles and cookie banners that no hand-made cover shows.
  "#tawk-bubble-container,iframe[title*='chat' i],#crisp-chatbox,.intercom-lightweight-app,#hubspot-messages-iframe-container," +
  "#onetrust-banner-sdk,#onetrust-consent-sdk,.cc-window,#cookie-notice,.cookie-notice,#CybotCookiebotDialog,[class*='whatsapp' i][class*='float' i]" +
  "{display:none!important}";

/**
 * Hides floating buttons (WhatsApp, call, back-to-top, side tabs): every fixed element smaller than most of the
 * screen. A fixed header spans the width, so it stays.
 */
const HIDE_FLOATING_JS =
  "for(const e of document.querySelectorAll('body *')){if(getComputedStyle(e).position!=='fixed')continue;" +
  "const r=e.getBoundingClientRect();if(r.width<innerWidth*0.6&&r.height<innerHeight*0.5)e.style.setProperty('display','none','important')}";

/**
 * Cloudflare Browser Run, used when a token with the "Browser Run - Edit" permission is set. Cloudflare renamed
 * Browser Rendering to Browser Run; the old path is tried when the new one is not found.
 */
async function viaCloudflare(url: string, size: Size): Promise<Buffer | null> {
  const e = env();
  const account = e.BROWSER_RUN_ACCOUNT_ID ?? e.D1_ACCOUNT_ID;
  const viewport = { ...VIEWPORT[size], deviceScaleFactor: size === "desktop" ? 1 : 2 };
  const body = JSON.stringify({
    url,
    viewport,
    ...(size === "mobile" ? { userAgent: IPHONE_UA } : {}),
    gotoOptions: { waitUntil: "networkidle2", timeout: 30_000 },
    addStyleTag: [{ content: REVEAL_CSS }],
    addScriptTag: [{ content: HIDE_FLOATING_JS }],
    waitForTimeout: SETTLE_MS,
    screenshotOptions: { type: "jpeg", quality: 86, fullPage: true },
  });
  for (const path of ["browser-run", "browser-rendering"]) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/${path}/screenshot`, {
      method: "POST",
      headers: { Authorization: `Bearer ${e.BROWSER_RUN_API_TOKEN}`, "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(60_000),
    });
    if (res.status === 404) continue;
    if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) {
      logger.warn("cloudflare screenshot refused", { status: res.status, detail: (await res.text()).slice(0, 300) });
      return null;
    }
    return Buffer.from(await res.arrayBuffer());
  }
  return null;
}

interface MicrolinkReply {
  status?: string;
  message?: string;
  data?: { screenshot?: { url?: string } };
}

/**
 * Microlink's screenshot API: works with no account (a small daily allowance, about 50 requests); a
 * MICROLINK_API_KEY moves it to the paid endpoint. The page address is sent to Microlink, so only public sites.
 */
async function viaMicrolink(url: string, size: Size): Promise<Buffer | null> {
  const key = env().MICROLINK_API_KEY;
  const q = new URLSearchParams({
    url,
    screenshot: "true",
    meta: "false",
    waitUntil: "networkidle2",
    waitForTimeout: String(SETTLE_MS),
    styles: REVEAL_CSS,
    scripts: HIDE_FLOATING_JS,
    "screenshot.fullPage": "true",
    "screenshot.type": "jpeg",
    "screenshot.quality": "86",
  });
  if (size === "desktop") {
    q.set("viewport.width", String(VIEWPORT.desktop.width));
    q.set("viewport.height", String(VIEWPORT.desktop.height));
    q.set("viewport.deviceScaleFactor", "1");
  } else {
    q.set("device", "iPhone 13");
  }
  const res = await fetch(`https://${key ? "pro" : "api"}.microlink.io/?${q}`, {
    headers: key ? { "x-api-key": key } : {},
    signal: AbortSignal.timeout(60_000),
  });
  const reply = (await res.json().catch(() => ({}))) as MicrolinkReply;
  const shotUrl = reply.data?.screenshot?.url;
  if (!res.ok || reply.status !== "success" || !shotUrl?.startsWith("https://")) {
    logger.warn("microlink screenshot refused", { status: res.status, message: reply.message });
    return null;
  }
  const img = await fetch(shotUrl, { signal: AbortSignal.timeout(45_000) });
  if (!img.ok || !(img.headers.get("content-type") ?? "").startsWith("image/")) return null;
  const buf = Buffer.from(await img.arrayBuffer());
  return buf.byteLength <= MAX_BYTES ? buf : null;
}

interface Split {
  first: Buffer;
  long: Buffer;
  sections: Buffer[];
}

/**
 * The first screen of a full-page picture, its top few screens for the video, and the next screens down that
 * have something on them for the gallery, all as JPEG.
 */
async function split(full: Buffer, size: Size): Promise<Split> {
  const open = () => sharp(full, { limitInputPixels: false });
  const m = await open().metadata();
  const width = m.width ?? VIEWPORT[size].width;
  const height = m.height ?? VIEWPORT[size].height;
  const screenH = Math.round((width * VIEWPORT[size].height) / VIEWPORT[size].width);
  const firstH = Math.min(height, screenH);
  const longH = Math.min(height, screenH * LONG[size].screens);
  const first = await open()
    .extract({ left: 0, top: 0, width, height: firstH })
    .jpeg({ quality: 88 })
    .toBuffer();
  const long = await open()
    .extract({ left: 0, top: 0, width, height: longH })
    .resize({ width: Math.min(width, LONG[size].width) })
    .jpeg({ quality: 84 })
    .toBuffer();
  const sections: Buffer[] = [];
  for (let i = 1; sections.length < LONG[size].sections && (i + 1) * screenH <= height && i < LONG[size].screens; i++) {
    const section = await open().extract({ left: 0, top: i * screenH, width, height: screenH }).jpeg({ quality: 88 }).toBuffer();
    const { channels } = await sharp(section).stats();
    const spread = channels.slice(0, 3).reduce((sum, c) => sum + c.stdev, 0) / 3;
    if (spread >= FLAT) sections.push(section);
  }
  return { first, long, sections };
}

async function capture(url: string, size: Size): Promise<Split | null> {
  try {
    const full = env().BROWSER_RUN_API_TOKEN ? await viaCloudflare(url, size) : await viaMicrolink(url, size);
    return full ? await split(full, size) : null;
  } catch (error: unknown) {
    logger.warn("site screenshot failed", error);
    return null;
  }
}

/**
 * Screenshots a public website at laptop and phone size, the whole page, with Cloudflare Browser Run when its
 * token is set, otherwise with Microlink's free tier. Returns null when neither worked, so callers fall back to
 * the page's share image.
 */
export async function screenshotSite(url: string): Promise<SiteShots | null> {
  const [desktop, mobile] = await Promise.all([capture(url, "desktop"), capture(url, "mobile")]);
  if (!desktop && !mobile) return null;
  return {
    desktop: desktop?.first ?? null,
    mobile: mobile?.first ?? null,
    sections: { desktop: desktop?.sections ?? [], mobile: mobile?.sections ?? [] },
    desktopLong: desktop?.long ?? null,
    mobileLong: mobile?.long ?? null,
  };
}
