"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ArrowLeft, RotateCw } from "@/components/icons";
import { PageHero } from "@/components/site/page-hero";

interface SiteErrorProps {
  error: Error & { digest?: string };
  retry: () => void;
}

/** Shown when a page fails to load (server error or a dropped connection), instead of a blank screen. */
export default function SiteError({ error, retry }: SiteErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <PageHero eyebrow="Error" title="This page didn't load" lead="Something went wrong on our side or the connection dropped. Try again in a moment.">
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
        <button type="button" onClick={() => retry()} className="btn btn-brand">
          <RotateCw className="size-4" aria-hidden="true" />
          Try again
        </button>
        <Link href="/" className="link inline-flex min-h-11 items-center gap-2 font-medium">
          <ArrowLeft className="size-4" aria-hidden="true" />
          Home
        </Link>
      </div>
    </PageHero>
  );
}
