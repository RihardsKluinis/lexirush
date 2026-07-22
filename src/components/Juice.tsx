"use client";

import { clsx } from "@/lib/clsx";

/**
 * Shared arcade juice: pixel particle bursts and floating score text.
 * Re-mount with a fresh `key` to replay; both are pure CSS animations
 * (steps() timing keeps them on the pixel grid) and auto-fade, so no
 * cleanup is needed.
 */

const BURST_DIRS: [number, number][] = [
  [0, -46],
  [33, -33],
  [46, 0],
  [33, 33],
  [0, 46],
  [-33, 33],
  [-46, 0],
  [-33, -33],
];

const BURST_COLORS = ["#ff6bc1", "#ffd24a", "#7ce8c3", "#7cb8ff", "#c39bff", "#fdf2ff"];

/** 8 pixel squares exploding outward from the parent's anchor point */
export function PixelBurst({
  colors = BURST_COLORS,
  size = 7,
  className,
}: {
  colors?: string[];
  size?: number;
  className?: string;
}) {
  return (
    <span className={clsx("pointer-events-none absolute z-30", className)} aria-hidden>
      {BURST_DIRS.map(([dx, dy], i) => (
        <span
          key={i}
          className="px-burst absolute"
          style={
            {
              width: size,
              height: size,
              background: colors[i % colors.length],
              "--dx": `${dx}px`,
              "--dy": `${dy}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}

/** big outlined score text that floats up and fades */
export function FloatText({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={clsx("px-float pop-text display pointer-events-none absolute z-30 whitespace-nowrap", className)}>
      {children}
    </span>
  );
}
