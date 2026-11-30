"use server";

import sharp from "sharp";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/dal";
import { buildCover } from "@/lib/import/cover";
import {
  fromAppStore,
  fromPlay,
  fromWebsite,
  type Listing,
} from "@/lib/import/listings";
import { logger } from "@/lib/logger";
import { processImage } from "@/lib/media";
import type { MediaDoc } from "@/lib/models";
import type { ReelStage, StageLayer } from "@/lib/reel/stage";

/** A site's address without its scheme or "www.", for the browser window on its cover. */
function hostOf(url: string): string {
  try {
    return new URL(url.trim()).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const input = z.object({
  playStore: z.string().max(500),
  appStore: z.string().max(500),
  website: z.string().max(500),
});

export interface ImportedAssets {
  title: string;
  summary: string;
  /** Case-study paragraphs as rich-text HTML ("" when none), from a store description or the site's About section. */
  body: string;
  features: string[];
  platforms: ("android" | "ios" | "web")[];
  icon: MediaDoc | null;
  cover: MediaDoc | null;
  gallery: MediaDoc[];
  /** What was found, for the message to the editor. */
  found: { icon: boolean; screens: number; cover: boolean };
  /**
   * The cover taken apart for the showcase video (the site scrolling in its window and phone, or the app's
   * screens stepping through its centre phone). Kept only in the form: make the video before leaving the page.
   */
  stage: ReelStage | null;
  /** True when a website link was given but its page could not be screenshotted, so only its share image was used. */
  siteShotsOff: boolean;
}

export type ImportResult =
  { ok: true; assets: ImportedAssets } | { ok: false; message: string };

/**
 * Reads a project's Google Play, App Store and website links and brings back its icon, its screenshots and a
 * designed cover made from them, stored and ready to be placed in the form. The editor reviews and saves; nothing
 * on the project changes until then.
 */
export async function importFromLinks(
  raw: z.infer<typeof input>,
): Promise<ImportResult> {
  await requireAdmin();
  const parsed = input.safeParse(raw);
  if (!parsed.success)
    return { ok: false, message: "Those links could not be read." };
  const { playStore, appStore, website } = parsed.data;
  if (!playStore.trim() && !appStore.trim() && !website.trim())
    return {
      ok: false,
      message: "Add a Google Play, App Store or website link first.",
    };

  try {
    const read = (
      url: string,
      reader: (u: string) => Promise<Listing | null>,
    ) => (url.trim() ? reader(url.trim()) : Promise.resolve(null));
    const [play, apple, web] = await Promise.all([
      read(playStore, fromPlay),
      read(appStore, fromAppStore),
      read(website, fromWebsite),
    ]);
    const listings = [play, apple, web].filter((l): l is Listing => l !== null);
    if (listings.length === 0)
      return {
        ok: false,
        message:
          "Nothing could be read from those links. Check them and try again.",
      };

    // Phone screens from Google Play when there are any (its colours are the store's own), else the App Store; a site gives one picture.
    const phoneSource =
      [play, apple].find((l) => l && l.shots.length > 0) ?? null;
    const shots = phoneSource ? phoneSource.shots : (web?.shots ?? []);
    const isPhone = Boolean(phoneSource);
    const iconBuf =
      [play, apple, web].map((l) => l?.icon ?? null).find((b) => b !== null) ??
      null;
    const title = listings.find((l) => l.title)?.title ?? "";
    const summary = listings.find((l) => l.summary)?.summary ?? "";
    // A store's own description first (written about the app), else the website's About and Story.
    const body = [play, apple, web].find((l) => l?.story?.body)?.story?.body ?? "";
    const features = [play, apple, web].find((l) => l?.story?.features.length)?.story?.features ?? [];
    const platforms: ImportedAssets["platforms"] = [];
    if (playStore.trim()) platforms.push("android");
    if (appStore.trim()) platforms.push("ios");
    if (website.trim()) platforms.push("web");

    const name = title || "Project";
    const icon = iconBuf
      ? await processImage(
          await sharp(iconBuf)
            .resize(256, 256, {
              fit: "contain",
              background: { r: 255, g: 255, b: 255, alpha: 0 },
            })
            .png()
            .toBuffer(),
          `${name} icon`,
        )
      : null;
    // A website with no app screens gives its page on a phone as well, as a second screen and on the cover.
    const mobile = !isPhone ? (web?.mobile ?? null) : null;
    // A captured site also gives screens further down its page: the laptop ones, then the phone ones.
    const more = !isPhone ? web?.sections : undefined;
    const screens = isPhone
      ? shots
      : [...shots, ...(more?.desktop ?? []), ...(mobile ? [mobile] : []), ...(more?.mobile ?? [])];
    const gallery: MediaDoc[] = [];
    const stored = new Map<Buffer, MediaDoc>();
    for (const [i, shot] of screens.slice(0, 6).entries()) {
      const doc = await processImage(shot, `${name}, screen ${i + 1}`);
      gallery.push(doc);
      stored.set(shot, doc);
    }
    /** A stage picture, stored once: a screen already in the gallery is reused. */
    const store = async (picture: Buffer, alt: string): Promise<string> => {
      const known = stored.get(picture);
      if (known) return known.url;
      const doc = await processImage(picture, alt);
      stored.set(picture, doc);
      return doc.url;
    };
    let cover: MediaDoc | null = null;
    let stage: ReelStage | null = null;
    if (shots.length > 0) {
      const chips = [
        playStore.trim() ? "Android" : null,
        appStore.trim() ? "iOS" : null,
        !isPhone && website.trim() ? "Website" : null,
      ].filter((c): c is string => c !== null);
      const built = await buildCover({
        icon: iconBuf,
        shots,
        phone: isPhone,
        chips,
        mobile,
        long: isPhone ? undefined : web?.long,
        domain: website.trim() ? hostOf(website) : "",
      });
      cover = await processImage(built.cover, `${name}, portfolio image`);
      try {
        const layers: StageLayer[] = [];
        for (const [i, l] of built.stage.layers.entries()) {
          const alt = `${name}, video layer ${i + 1}`;
          if (l.kind === "cycle") layers.push({ ...l, pictures: await Promise.all(l.pictures.map((p) => store(p, alt))) });
          else layers.push({ ...l, picture: await store(l.picture, alt) });
        }
        stage = { ...built.stage, layers };
      } catch (error: unknown) {
        // The cover and screens are still worth having; the video can be made the plain way.
        logger.warn("showcase stage could not be stored", error);
      }
    }
    if (!icon && !cover && gallery.length === 0)
      return {
        ok: false,
        message: "The links were found, but they gave no images.",
      };
    return {
      ok: true,
      assets: {
        title,
        summary,
        body,
        features,
        platforms,
        icon,
        cover,
        gallery,
        found: {
          icon: icon !== null,
          screens: gallery.length,
          cover: cover !== null,
        },
        stage,
        siteShotsOff: Boolean(web) && !isPhone && web?.captured === false,
      },
    };
  } catch (error: unknown) {
    logger.error("import from links failed", error);
    return {
      ok: false,
      message: "Could not read those links. Please try again.",
    };
  }
}
