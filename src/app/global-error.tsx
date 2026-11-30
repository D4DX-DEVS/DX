"use client";

import { useEffect } from "react";

interface GlobalErrorProps {
  error: Error & { digest?: string };
  retry: () => void;
}

/**
 * Last-resort fallback when the root layout itself fails. It replaces the whole document,
 * so global styles are not loaded: everything here is styled inline.
 */
export default function GlobalError({ error, retry }: GlobalErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100vh", display: "grid", placeItems: "center", background: "#070a12", color: "#e8ecf5", fontFamily: "system-ui, sans-serif", padding: "0 16px" }}>
        <title>Something went wrong · D4DX Innovations</title>
        <main style={{ maxWidth: 480, textAlign: "center" }}>
          <h1 style={{ fontSize: 28, fontWeight: 500, margin: "0 0 12px" }}>This page didn&apos;t load</h1>
          <p style={{ margin: "0 0 28px", color: "#a3acc2", lineHeight: 1.5 }}>Something went wrong on our side or the connection dropped. Try again in a moment.</p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" onClick={() => retry()} style={{ minHeight: 44, padding: "0 20px", borderRadius: 999, border: 0, background: "#2d50d2", color: "#fff", fontSize: 15, cursor: "pointer" }}>
              Try again
            </button>
            {/* A full page load, since the client router may be the thing that broke. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" style={{ minHeight: 44, padding: "0 20px", borderRadius: 999, border: "1px solid #2a3142", color: "#e8ecf5", fontSize: 15, display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
              Home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
