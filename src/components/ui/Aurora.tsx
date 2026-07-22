"use client";

import { useMemo } from "react";
import { hashSeed, mulberry32 } from "@/lib/random";

/**
 * PixelSky (kept the Aurora name so pages stay stable):
 * deterministic starfield of twinkling 2–3px squares, two drifting
 * pixel clouds, and a faint horizon glow tinted by the language accent.
 */
export function Aurora({ intensity = 1 }: { intensity?: number }) {
  const stars = useMemo(() => {
    const rand = mulberry32(hashSeed("lexirush-sky"));
    return Array.from({ length: 44 }, (_, i) => ({
      id: i,
      x: rand() * 100,
      y: rand() * 92,
      size: rand() > 0.75 ? 3 : 2,
      delay: rand() * 4,
      dur: 2.4 + rand() * 3,
      color: ["#fdf2ff", "#ffd24a", "#ff9ad5", "#7ce8c3"][Math.floor(rand() * 4)],
    }));
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-void">
      {/* horizon accent glow */}
      <div
        className="absolute inset-x-0 bottom-0 h-48"
        style={{
          background: "linear-gradient(to top, color-mix(in oklab, var(--acc-a) 14%, transparent), transparent)",
          opacity: intensity,
        }}
      />
      {/* stars */}
      {stars.map((s) => (
        <span
          key={s.id}
          className="absolute"
          style={{
            left: `${s.x}%`,
            top: `${s.y}%`,
            width: s.size,
            height: s.size,
            background: s.color,
            opacity: 0.8,
            animation: `px-twinkle ${s.dur}s steps(2, end) ${s.delay}s infinite`,
          }}
        />
      ))}
      {/* pixel clouds */}
      <PixelCloud top="12%" duration={95} delay={-30} />
      <PixelCloud top="30%" duration={130} delay={-80} scale={0.7} />
    </div>
  );
}

function PixelCloud({ top, duration, delay, scale = 1 }: { top: string; duration: number; delay: number; scale?: number }) {
  return (
    <div
      className="absolute left-0"
      style={{ top, animation: `px-drift ${duration}s linear ${delay}s infinite`, transform: `scale(${scale})` }}
    >
      <svg width="96" height="36" viewBox="0 0 32 12" shapeRendering="crispEdges" opacity="0.14">
        <g fill="#fdf2ff">
          <rect x="6" y="6" width="20" height="4" />
          <rect x="9" y="3" width="8" height="3" />
          <rect x="19" y="4" width="6" height="2" />
          <rect x="4" y="8" width="24" height="2" />
        </g>
      </svg>
    </div>
  );
}
