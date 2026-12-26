"use client";

import { errorCopy } from "./error-copy.ts";

interface BareErrorScreenProps {
  locale: keyof typeof errorCopy;
  onRetry: () => void;
}

/**
 * An error screen that needs nothing else from the site: no design system, no
 * stylesheet and no further download. It shows when those are the things that
 * failed, or while they load.
 */
export function BareErrorScreen({ locale, onRetry }: BareErrorScreenProps) {
  const strings = errorCopy[locale];

  return (
    <main
      role="alert"
      // The styles follow `ErrorScreen`, which replaces this screen once it has
      // loaded. They are literal values because the stylesheet, which holds the
      // design tokens, can be missing here.
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "60dvh",
        fontFamily:
          "Haffer, system-ui, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        textAlign: "center",
        padding: "3.5rem 2.25rem 1rem",
      }}
    >
      <h1
        style={{
          fontSize: "clamp(1.4rem, 1.1rem + 1.2vw, 2rem)",
          fontWeight: 600,
          lineHeight: 1.24,
          letterSpacing: "-0.015em",
          margin: 0,
        }}
      >
        {strings.heading}
      </h1>
      <p style={{ fontSize: "1rem", opacity: 0.67, margin: "0.5rem 0 1rem" }}>
        {strings.description}
      </p>
      <button
        type="button"
        onClick={onRetry}
        style={{
          height: "2.5rem",
          padding: "0 0.75rem",
          fontFamily: "inherit",
          fontSize: "0.875rem",
          fontWeight: 500,
          letterSpacing: "inherit",
          border: "none",
          borderRadius: "0.75rem",
          backgroundColor: "light-dark(#2b2b2b, #efefef)",
          color: "light-dark(#fff, #000)",
          cursor: "pointer",
        }}
      >
        {strings.retry}
      </button>
    </main>
  );
}
