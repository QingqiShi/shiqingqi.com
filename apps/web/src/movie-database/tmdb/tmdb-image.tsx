"use client";

import { Skeleton } from "@tuja/ui/components/skeleton";
import type { StyleProp } from "@tuja/ui/types";
import { useState, type ComponentProps, type ReactNode } from "react";
import { buildTmdbSrcSet } from "./build-tmdb-src-set.ts";

interface TmdbImageProps {
  baseUrl: string;
  sizeConfig: ReadonlyArray<string>;
  path: string;
  alt: string;
  sizes: string;
  imgCss?: StyleProp;
  /** Layout of the loading skeleton in its box, such as an absolute inset. */
  skeletonCss?: StyleProp;
  skeletonFill?: boolean;
  skeletonShape?: ComponentProps<typeof Skeleton>["shape"];
  errorFallback?: ReactNode;
  loading?: "lazy" | "eager";
}

/**
 * Shared component for rendering TMDB images with loading skeleton and error fallback.
 * Handles loaded/errored state, the ref callback for detecting cached images,
 * and srcSet generation.
 */
export function TmdbImage({
  baseUrl,
  sizeConfig,
  path,
  alt,
  sizes,
  imgCss,
  skeletonCss,
  skeletonFill,
  skeletonShape,
  errorFallback = null,
  loading = "lazy",
}: TmdbImageProps) {
  const { src, srcSet } = buildTmdbSrcSet(baseUrl, sizeConfig, path);
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  // Reset on `path` change, so that the loaded or errored state of the
  // previous image does not carry over. This matters when one component
  // instance gets a new path, for example when a refetch brings another poster
  // for the title that a card in `MediaGrid` is keyed by. Without the reset,
  // one 404 would keep the card on the error fallback for as long as it stays
  // mounted. This is the pattern from React's "Resetting state when a prop
  // changes" docs. Do not replace it with useEffect, which adds a render and a
  // paint.
  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) {
    setPrevPath(path);
    setLoaded(false);
    setErrored(false);
  }

  if (errored) {
    return <>{errorFallback}</>;
  }

  return (
    <>
      {!loaded && (
        <Skeleton fill={skeletonFill} shape={skeletonShape} css={skeletonCss} />
      )}
      {/* TMDB images are already optimized by the provider — no need for next/image */}
      <img
        css={[imgCss]}
        alt={alt}
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        loading={loading}
        decoding="async"
        onLoad={() => {
          setLoaded(true);
        }}
        onError={() => {
          setErrored(true);
        }}
        ref={(el) => {
          // Adopt the decoded state of images the browser served from cache
          // without firing onLoad — naturalWidth > 0 means a decoded image is
          // in memory. Only ever conclude *success* here; leave *failure* to
          // onError. iOS Safari reports `complete === true` with
          // `naturalWidth === 0` for loading="lazy" images that haven't loaded
          // yet (deferred, off-screen) — Chrome reports `complete === false`.
          // Treating that as a failed fetch flipped every poster to the "No
          // Poster" fallback on iOS and removed the <img>, so it never loaded.
          if (el?.complete && el.naturalWidth > 0) {
            setLoaded(true);
          }
        }}
      />
    </>
  );
}
