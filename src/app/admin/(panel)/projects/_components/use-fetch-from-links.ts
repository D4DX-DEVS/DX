"use client";

import { useState } from "react";
import type { UseFormGetValues, UseFormSetValue } from "react-hook-form";
import { toast } from "sonner";
import { importFromLinks } from "@/lib/actions/admin/import-links";
import type { ReelStage } from "@/lib/reel/stage";
import type { ProjectInput } from "@/lib/schemas/admin";

/**
 * Brings a project's icon, screenshots and a designed cover from its store and website links into the form
 * (filling only what is empty), and keeps the cover's showcase stage for the video maker.
 */
export function useFetchFromLinks(
  getValues: UseFormGetValues<ProjectInput>,
  setValue: UseFormSetValue<ProjectInput>,
) {
  const [fetching, setFetching] = useState(false);
  const [stage, setStage] = useState<ReelStage | null>(null);

  async function fetchFromLinks() {
    setFetching(true);
    try {
      const links = getValues("links");
      const result = await importFromLinks({
        playStore: links.playStore,
        appStore: links.appStore,
        website: links.website,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      const a = result.assets;
      if (a.stage) setStage(a.stage);
      const mark = { shouldDirty: true, shouldValidate: true };
      const added: string[] = [];
      if (a.icon && !getValues("icon")) {
        setValue("icon", a.icon, mark);
        added.push("the icon");
      }
      if (a.cover && !getValues("cover")) {
        setValue("cover", a.cover, mark);
        added.push("a cover");
      }
      if (a.gallery.length > 0 && getValues("gallery").length === 0) {
        setValue("gallery", a.gallery, mark);
        added.push(
          `${a.gallery.length} screenshot${a.gallery.length === 1 ? "" : "s"}`,
        );
      }
      if (a.title && !getValues("title").trim())
        setValue("title", a.title, mark);
      if (a.summary && !getValues("summary").trim())
        setValue("summary", a.summary.slice(0, 320), mark);
      // The body counts as empty when the editor holds only empty paragraphs.
      if (a.body && !getValues("body").replace(/<[^>]+>/g, "").trim()) {
        setValue("body", a.body, mark);
        added.push("the description");
      }
      if (a.features.length > 0 && getValues("features").length === 0) {
        setValue("features", a.features, mark);
        added.push(`${a.features.length} key feature${a.features.length === 1 ? "" : "s"}`);
      }
      setValue(
        "platforms",
        Array.from(new Set([...getValues("platforms"), ...a.platforms])),
        mark,
      );
      toast.success(
        added.length
          ? `Added ${added.join(", ")}. Check them, then save.`
          : "Those fields are already filled, so nothing was replaced. Clear a field to fetch it again.",
      );
      if (a.siteShotsOff)
        toast.info(
          "The website could not be screenshotted just now (the free daily limit may be used up), so its share image was used. Try again later, or upload screenshots yourself.",
        );
    } finally {
      setFetching(false);
    }
  }

  return { fetching, fetchFromLinks, stage };
}
