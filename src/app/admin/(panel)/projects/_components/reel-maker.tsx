"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Clapperboard, Loader2, Sparkles, X } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { uploadVideo } from "@/lib/actions/admin/media";
import { REEL_MOTIONS, REEL_MOTION_LABELS, type ReelMotion } from "@/lib/reel/plan";
import { MAX_REEL_SCREENS, ReelError, canMakeReels, makeReel, type ReelSource } from "@/lib/reel/render";
import type { ReelStage } from "@/lib/reel/stage";
import { makeShowcase } from "@/lib/reel/stage-render";
import type { MediaInput } from "@/lib/schemas/admin";

const noSubscribe = () => () => undefined;
const HOLDS = ["2", "2.5", "3", "4"] as const;
/** The showcase plays the cover's own design; the other motions move whole screens. */
type Style = "showcase" | ReelMotion;

type Phase = { kind: "idle" } | { kind: "making"; share: number } | { kind: "uploading" };

interface ReelMakerProps {
  cover: MediaInput | null;
  gallery: MediaInput[];
  /** The current video, shown as a preview. "" when there is none. */
  value: string;
  onChange: (url: string) => void;
  /** Fills the icon, screenshots and cover from the project's links. */
  onFetch: () => Promise<void>;
  /** The cover taken apart, from the last fetch: the site scrolls in its window and phone, or the app's screens step through its phone. */
  stage: ReelStage | null;
  fetching: boolean;
  hasLinks: boolean;
}

/** The screens a video is made from: the cover, then the gallery, without repeats. */
function sourcesOf(cover: MediaInput | null, gallery: MediaInput[]): ReelSource[] {
  const seen = new Set<string>();
  const out: ReelSource[] = [];
  for (const m of [...(cover ? [cover] : []), ...gallery]) {
    if (seen.has(m.url)) continue;
    seen.add(m.url);
    out.push({ url: m.url, width: m.width, height: m.height });
  }
  return out;
}

/**
 * Makes the preview video from the project's own screens, in this browser, and uploads it: a looping MP4 that
 * moves through the cover and gallery the way the home page card does.
 */
export function ReelMaker({ cover, gallery, value, onChange, onFetch, stage, fetching, hasLinks }: ReelMakerProps) {
  const [chosen, setChosen] = useState<Style>("showcase");
  // The showcase needs a stage from a fetch; without one the plain slide show is made.
  const style: Style = chosen === "showcase" && !stage ? "push" : chosen;
  const showcase = style === "showcase" && stage !== null;
  const [hold, setHold] = useState<(typeof HOLDS)[number]>("2.5");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  // Read once in the browser; the server render assumes support so the controls do not flash.
  const supported = useSyncExternalStore(noSubscribe, canMakeReels, () => true);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const sources = sourcesOf(cover, gallery);
  const used = Math.min(sources.length, MAX_REEL_SCREENS);
  const seconds = showcase ? Math.round(stage.seconds) : Math.round(used * Number(hold));
  const busy = phase.kind !== "idle";

  async function make() {
    const controller = new AbortController();
    abort.current = controller;
    setPhase({ kind: "making", share: 0 });
    try {
      const onProgress = (share: number) => setPhase({ kind: "making", share });
      const blob = showcase
        ? await makeShowcase({ stage, signal: controller.signal, onProgress })
        : await makeReel({ sources, hold: Number(hold), motion: style as ReelMotion, signal: controller.signal, onProgress });
      setPhase({ kind: "uploading" });
      const form = new FormData();
      form.set("file", new File([blob], "preview.mp4", { type: "video/mp4" }));
      const result = await uploadVideo(form);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      onChange(result.url);
      toast.success("Video made. Save the project to keep it.");
    } catch (error: unknown) {
      if (controller.signal.aborted) {
        toast.info("Stopped making the video.");
      } else {
        toast.error(error instanceof ReelError ? error.message : "Could not make the video. Try again, or upload one instead.");
      }
    } finally {
      abort.current = null;
      setPhase({ kind: "idle" });
    }
  }

  if (!supported) {
    return (
      <p className="max-w-md rounded-xl border border-border bg-raised-2 p-4 text-sm text-soft">
        This browser cannot make videos. Open the admin in a recent Chrome or Edge, or upload a video instead.
      </p>
    );
  }

  return (
    <div className="flex max-w-md flex-col gap-4">
      {value ? (
        <div className="space-y-2">
          <video key={value} src={value} muted loop autoPlay playsInline controls preload="metadata" className="aspect-[4/3] w-full rounded-xl border border-border bg-black object-cover" />
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange("")} disabled={busy}>
            <X className="size-4" aria-hidden="true" />
            Remove video
          </Button>
        </div>
      ) : null}

      {sources.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-dashed border-border p-4 text-sm text-soft">
          <p>The video is made from the cover and gallery screens. Add them above{hasLinks ? ", or fetch them from the links" : ", or add store and website links and fetch them"}.</p>
          {hasLinks ? (
            <Button type="button" variant="outline" size="sm" onClick={() => void onFetch()} disabled={fetching}>
              {fetching ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
              {fetching ? "Fetching…" : "Fetch screens from links"}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="reel-motion">Motion</Label>
              <Select value={style} onValueChange={(v) => setChosen(v as Style)} disabled={busy}>
                <SelectTrigger id="reel-motion" className="w-full min-h-11 sm:min-h-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {stage ? <SelectItem value="showcase">Showcase, like the cover</SelectItem> : null}
                  {REEL_MOTIONS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {REEL_MOTION_LABELS[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reel-hold">Each screen</Label>
              <Select value={hold} onValueChange={(v) => setHold(v as (typeof HOLDS)[number])} disabled={busy || showcase}>
                <SelectTrigger id="reel-hold" className="w-full min-h-11 sm:min-h-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {HOLDS.map((h) => (
                    <SelectItem key={h} value={h}>
                      {h} seconds
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs text-soft">
            {showcase ? (
              <>
                About {seconds} seconds, looping. {stage.layers.some((l) => l.kind === "cycle") ? "The cover stays still while the phone steps through the app's screens." : "The cover stays still while the site scrolls in its browser window and on the phone."}
              </>
            ) : (
              <>
                {used} {used === 1 ? "screen" : "screens"}, about {seconds} seconds, looping.
                {sources.length > MAX_REEL_SCREENS ? ` Uses the first ${MAX_REEL_SCREENS}.` : ""} Phone screens stand on a blurred backdrop, wide ones fill the frame.
                {hasLinks && !stage ? " Fetch from the links for the showcase video, made from the cover's design." : ""}
              </>
            )}
          </p>
          {phase.kind === "idle" ? (
            <Button type="button" onClick={make} className="self-start bg-brand text-on-brand hover:bg-[var(--brand-strong)]">
              <Clapperboard className="size-4" aria-hidden="true" />
              {value ? "Make a new video" : "Make video"}
            </Button>
          ) : (
            <div className="space-y-2" role="status" aria-live="polite">
              <div className="flex items-center justify-between text-sm text-soft">
                <span className="flex items-center gap-2">
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  {phase.kind === "making" ? `Making the video… ${Math.round(phase.share * 100)}%` : "Uploading…"}
                </span>
                {phase.kind === "making" ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => abort.current?.abort()}>
                    Stop
                  </Button>
                ) : null}
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-raised-2">
                <div className="h-full bg-brand transition-[width]" style={{ width: `${phase.kind === "making" ? Math.round(phase.share * 100) : 100}%` }} />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
