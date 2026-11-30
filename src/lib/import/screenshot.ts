import "server-only";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";

/** A website as a visitor sees it, on a laptop and on a phone. */
export interface SiteShots {
  desktop: Buffer | null;
  mobile: Buffer | null;
}

const IPHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const MAX_BYTES = 15 * 1024 * 1024;

type Size = "desktop" | "mobile";

/**
 * Cloudflare Browser Run, used when a token with the "Browser Run - Edit" permission is set. Cloudflare renamed
 * Browser Rendering to Browser Run; the old path is tried when the new one is not found.
 */
async function viaCloudflare(url: string, size: Size): Promise<Buffer | null> {
  const e = env();
  const account = e.BROWSER_RUN_ACCOUNT_ID ?? e.D1_ACCOUNT_ID;
  const viewport = size === "desktop" ? { width: 1440, height: 900, deviceScaleFactor: 1 } : { width: 390, height: 844, deviceScaleFactor: 2 };
  const body = JSON.stringify({
    url,
    viewport,
    ...(size === "mobile" ? { userAgent: IPHONE_UA } : {}),
    gotoOptions: { waitUntil: "networkidle2", timeout: 30_000 },
    screenshotOptions: { type: "jpeg", quality: 88, fullPage: false },
  });
  for (const path of ["browser-run", "browser-rendering"]) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/${path}/screenshot`, {
      method: "POST",
      headers: { Authorization: `Bearer ${e.BROWSER_RUN_API_TOKEN}`, "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(45_000),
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
  const q = new URLSearchParams({ url, screenshot: "true", meta: "false", waitUntil: "networkidle2" });
  if (size === "desktop") {
    q.set("viewport.width", "1440");
    q.set("viewport.height", "900");
    q.set("viewport.deviceScaleFactor", "1");
  } else {
    q.set("device", "iPhone 13");
  }
  const res = await fetch(`https://${key ? "pro" : "api"}.microlink.io/?${q}`, {
    headers: key ? { "x-api-key": key } : {},
    signal: AbortSignal.timeout(45_000),
  });
  const reply = (await res.json().catch(() => ({}))) as MicrolinkReply;
  const shotUrl = reply.data?.screenshot?.url;
  if (!res.ok || reply.status !== "success" || !shotUrl?.startsWith("https://")) {
    logger.warn("microlink screenshot refused", { status: res.status, message: reply.message });
    return null;
  }
  const img = await fetch(shotUrl, { signal: AbortSignal.timeout(30_000) });
  if (!img.ok || !(img.headers.get("content-type") ?? "").startsWith("image/")) return null;
  const buf = Buffer.from(await img.arrayBuffer());
  return buf.byteLength <= MAX_BYTES ? buf : null;
}

async function capture(url: string, size: Size): Promise<Buffer | null> {
  try {
    return env().BROWSER_RUN_API_TOKEN ? await viaCloudflare(url, size) : await viaMicrolink(url, size);
  } catch (error: unknown) {
    logger.warn("site screenshot failed", error);
    return null;
  }
}

/**
 * Screenshots a public website at laptop and phone size: with Cloudflare Browser Run when its token is set,
 * otherwise with Microlink's free tier. Returns null when neither worked, so callers fall back to the page's share image.
 */
export async function screenshotSite(url: string): Promise<SiteShots | null> {
  const [desktop, mobile] = await Promise.all([capture(url, "desktop"), capture(url, "mobile")]);
  return desktop || mobile ? { desktop, mobile } : null;
}
