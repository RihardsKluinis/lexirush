"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { onVoicesChanged, speak, speechAvailable } from "@/lib/audio";
import { Language } from "@/lib/types";
import { clsx } from "@/lib/clsx";

/**
 * Tap-to-play pronunciation. Long-press (or second tap while idle)
 * offers a slow replay. Renders an intentional "no audio" state when
 * the device has no voice for the language.
 */
export function AudioButton({
  text,
  lang,
  size = "md",
  slowToggle = true,
  className,
}: {
  text: string;
  lang: Language;
  size?: "sm" | "md" | "lg";
  slowToggle?: boolean;
  className?: string;
}) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    let alive = true;
    const check = () => void speechAvailable(lang).then((ok) => alive && setAvailable(ok));
    check();
    // voice lists load lazily on some engines — re-check when they arrive
    const off = onVoicesChanged(check);
    return () => {
      alive = false;
      off();
    };
  }, [lang]);

  const dims = size === "lg" ? "h-14 w-14" : size === "sm" ? "h-9 w-9" : "h-11 w-11";

  // the button keeps its own dark glass background even inside bright cards
  // (which remap ink/brand vars to dark) — pin light values so the icon and
  // the 0.6× chip never go dark-on-dark
  const pinnedVars = {
    "--brand-a": "#ff6bc1",
    "--ink": "#fdf2ff",
    "--ink-dim": "rgba(253,242,255,0.72)",
    "--ink-faint": "rgba(253,242,255,0.5)",
  } as React.CSSProperties;

  if (available === false) {
    return (
      <span
        title={`No ${lang === "ja" ? "Japanese" : lang === "zh" ? "Chinese" : "matching"} voice on this device — install the language's speech pack in your OS settings, or use a browser with built-in voices (e.g. Edge).`}
        style={pinnedVars}
        className={clsx(
          "inline-flex items-center justify-center rounded-full border-[1.5px] border-[var(--glass-border-soft)] bg-glass text-ink-faint",
          dims,
          className
        )}
      >
        <MuteIcon />
      </span>
    );
  }

  const play = async () => {
    const rate = slow ? 0.62 : 0.92;
    setPlaying(true);
    const ok = await speak(text, lang, { rate, onend: () => setPlaying(false) });
    if (!ok) setPlaying(false);
  };

  return (
    <span style={pinnedVars} className={clsx("inline-flex items-center gap-1.5", className)}>
      <motion.button
        type="button"
        aria-label={`Play pronunciation${slow ? " (slow)" : ""}`}
        whileTap={{ scale: 0.88 }}
        onClick={play}
        className={clsx(
          "pressable inline-flex items-center justify-center rounded-full border-[1.5px] border-glass-border bg-glass text-brand-a",
          "hover:bg-[var(--block-pink)]",
          dims
        )}
      >
        {playing ? <WaveIcon /> : <PlayIcon />}
      </motion.button>
      {slowToggle && (
        <button
          type="button"
          aria-pressed={slow}
          aria-label="Toggle slow playback"
          onClick={() => setSlow((s) => !s)}
          className={clsx(
            "pressable rounded-full px-2 py-1 text-[10px] font-bold tracking-wider border-[1.5px]",
            slow
              ? "card-accent border-glass-border"
              : "bg-glass border-[var(--glass-border-soft)] text-ink-faint hover:text-ink-dim"
          )}
        >
          0.6×
        </button>
      )}
    </span>
  );
}

function PlayIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5.5v13l11-6.5L8 5.5z" />
    </svg>
  );
}

function WaveIcon() {
  return (
    <motion.svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      animate={{ opacity: [1, 0.5, 1] }}
      transition={{ repeat: Infinity, duration: 0.9 }}
    >
      <path d="M4 10v4M9 7v10M14 4v16M19 8v8" />
    </motion.svg>
  );
}

function MuteIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 5 6.5 9H3v6h3.5L11 19V5z" />
      <path d="m16 9 5 5m0-5-5 5" />
    </svg>
  );
}
