"use client";
/* eslint-disable @next/next/no-img-element -- covers are pre-sized WebP from our own server */

import { FALLBACK_TINT } from "@murmur/shared/client";
import { useLayoutEffect, useRef, useState } from "react";

/**
 * Square cover art. Without artwork it falls back to a tinted tile with the title,
 * like the mockups, so a book never shows as a blank box.
 */
export function Cover({
  src,
  color,
  title,
  subtitle,
  className = "",
  large = false,
}: {
  src: string | null;
  color: string | null;
  title: string;
  subtitle?: string | null;
  className?: string;
  large?: boolean;
}) {
  const style = { "--tint": color ?? FALLBACK_TINT.artwork } as React.CSSProperties;
  // A picture that won't load (a show's directory artwork gone, say) gets the tile instead.
  const [failed, setFailed] = useState<string | null>(null);
  if (src && failed !== src) return <CoverImage key={src} src={src} className={className} style={style} onFail={() => setFailed(src)} />;
  return (
    <div className={`cover cover-fallback ${large ? "cover-fallback-large" : ""} ${className}`} style={style} aria-hidden="true">
      <span className="cover-fallback-title">{title}</span>
      {subtitle ? <span className="cover-fallback-sub">{subtitle}</span> : null}
    </div>
  );
}

/** Fades in once loaded. Images already in the cache, or loaded before hydration, show at once. */
function CoverImage({ src, className, style, onFail }: { src: string; className: string; style: React.CSSProperties; onFail: () => void }) {
  const ref = useRef<HTMLImageElement>(null);
  const [pending, setPending] = useState(false);
  useLayoutEffect(() => {
    const img = ref.current;
    if (!img) return;
    if (!img.complete) setPending(true);
    // Failed before hydration, so onError never ran here.
    else if (img.naturalWidth === 0) onFail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <img
      ref={ref}
      className={`cover ${pending ? "pending" : ""} ${className}`}
      style={style}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onLoad={() => setPending(false)}
      onError={onFail}
    />
  );
}
