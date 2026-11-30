"use client";

import { useState } from "react";
import { VideoField } from "@/components/admin/fields/video-field";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ReelStage } from "@/lib/reel/stage";
import type { MediaInput } from "@/lib/schemas/admin";
import { ReelMaker } from "./reel-maker";

type Mode = "make" | "upload";

interface ProjectVideoFieldProps {
  id: string;
  value: string;
  onChange: (url: string) => void;
  invalid?: boolean;
  cover: MediaInput | null;
  gallery: MediaInput[];
  onFetch: () => Promise<void>;
  /** The showcase stage from the last fetch, when there was one. */
  stage: ReelStage | null;
  fetching: boolean;
  hasLinks: boolean;
}

/** The preview video: made here from the project's screens, or uploaded (or linked) by hand. */
export function ProjectVideoField({ id, value, onChange, invalid, cover, gallery, onFetch, stage, fetching, hasLinks }: ProjectVideoFieldProps) {
  // A project with a video someone uploaded opens on Upload; everything else on Make.
  const [mode, setMode] = useState<Mode>(value ? "upload" : "make");
  return (
    <Tabs value={mode} onValueChange={(v) => setMode(v as Mode)} className="gap-3">
      <TabsList aria-label="How to add the video">
        <TabsTrigger value="make">Make from screens</TabsTrigger>
        <TabsTrigger value="upload">Upload or link</TabsTrigger>
      </TabsList>
      <TabsContent value="make">
        <ReelMaker cover={cover} gallery={gallery} value={value} onChange={onChange} onFetch={onFetch} stage={stage} fetching={fetching} hasLinks={hasLinks} />
      </TabsContent>
      <TabsContent value="upload">
        <VideoField id={id} value={value} onChange={onChange} invalid={invalid} />
      </TabsContent>
    </Tabs>
  );
}
