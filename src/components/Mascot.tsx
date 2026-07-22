"use client";

import { useEffect, useState } from "react";
import { clsx } from "@/lib/clsx";

/**
 * Pip — LexiRush's pixel mascot. A 16×14 sprite drawn from a char grid:
 *   O outline · P body pink · D shade · W eye white · B pupil
 *   K blush gold · M mouth
 * Poses swap eye/mouth rows; idle blinks every few seconds.
 */

type Pose = "idle" | "happy" | "sad" | "cheer";

const BASE = [
  "..OO........OO..",
  ".OPPO......OPPO.",
  ".OPDPO....OPDPO.",
  "..OPPPOOOOPPPO..",
  "..OPPPPPPPPPPO..",
  ".OPPPPPPPPPPPPO.",
  ".OP&&PPPPPP&&PO.",
  ".OP##PPPPPP##PO.",
  "OPPPPPPPPPPPPPPO",
  "OPKPPPP@@PPPPKPO",
  "OPPPPPPPPPPPPPPO",
  ".OPPPPPPPPPPPPO.",
  "..OODPPPPPPDOO..",
  "....OO....OO....",
];

/* eye top (&&), eye bottom (##), mouth (@@) per pose */
const FACES: Record<string, { eyeTop: string; eyeBottom: string; mouth: string }> = {
  open: { eyeTop: "WB", eyeBottom: "WB", mouth: "OO" },
  blink: { eyeTop: "PP", eyeBottom: "OO", mouth: "OO" },
  happy: { eyeTop: "OO", eyeBottom: "PP", mouth: "MM" },
  sad: { eyeTop: "PP", eyeBottom: "BB", mouth: "PP" },
};

const COLORS: Record<string, string> = {
  O: "#0a0518",
  P: "#ff9ad5",
  D: "#e258a8",
  W: "#fdf2ff",
  B: "#1a0b24",
  K: "#ffd24a",
  M: "#ff5d5d",
};

function buildGrid(face: { eyeTop: string; eyeBottom: string; mouth: string }): string[] {
  return BASE.map((row) =>
    row
      .replaceAll("&&", face.eyeTop)
      .replaceAll("##", face.eyeBottom)
      .replaceAll("@@", face.mouth)
  );
}

export function Mascot({
  pose = "idle",
  size = 72,
  className,
  bounce = true,
}: {
  pose?: Pose;
  size?: number;
  className?: string;
  bounce?: boolean;
}) {
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    if (pose !== "idle") return;
    let closeTimer: ReturnType<typeof setTimeout>;
    const interval = setInterval(() => {
      setBlink(true);
      closeTimer = setTimeout(() => setBlink(false), 160);
    }, 3200);
    return () => {
      clearInterval(interval);
      clearTimeout(closeTimer);
    };
  }, [pose]);

  const face =
    pose === "happy" || pose === "cheer"
      ? FACES.happy
      : pose === "sad"
        ? FACES.sad
        : blink
          ? FACES.blink
          : FACES.open;

  const grid = buildGrid(face);
  const px = size / 16;

  return (
    <span
      className={clsx("inline-block select-none", bounce && pose !== "sad" && "px-bounce", className)}
      style={pose === "cheer" ? { animationDuration: "0.55s" } : undefined}
      role="img"
      aria-label="Pip, the LexiRush mascot"
    >
      <svg
        width={size}
        height={(size / 16) * 14}
        viewBox="0 0 16 14"
        shapeRendering="crispEdges"
        style={{ display: "block", width: size, height: px * 14 }}
      >
        {grid.map((row, y) =>
          row.split("").map((ch, x) => {
            const color = COLORS[ch];
            if (!color) return null;
            return <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={color} />;
          })
        )}
      </svg>
    </span>
  );
}

/** small pixel sparkle burst used around Pip and in games */
export function PixelSparkle({ className, color = "#ffd24a" }: { className?: string; color?: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 9 9" shapeRendering="crispEdges" className={className} aria-hidden>
      <g fill={color}>
        <rect x="4" y="0" width="1" height="3" />
        <rect x="4" y="6" width="1" height="3" />
        <rect x="0" y="4" width="3" height="1" />
        <rect x="6" y="4" width="3" height="1" />
        <rect x="4" y="4" width="1" height="1" fill="#fdf2ff" />
      </g>
    </svg>
  );
}
