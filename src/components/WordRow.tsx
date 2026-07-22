"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  VocabEntry,
  LANGUAGE_META,
  WordProgress,
  DEFAULT_SCRIPT,
  displayWord,
  displayReading,
  displayUsesCjk,
} from "@/lib/types";
import { useLexi } from "@/lib/store";
import { AudioButton } from "./AudioButton";
import { clsx } from "@/lib/clsx";

const BLOCKS = ["block-pink", "block-yellow", "block-blue", "block-lilac"] as const;

/** Pixel "product card" word row: colourful header, dark readable detail. */
export function WordRow({
  entry,
  progress,
  blockIndex,
}: {
  entry: VocabEntry;
  progress?: WordProgress;
  /** rotate pastel fills like shop shelves; omit for plain panel */
  blockIndex?: number;
}) {
  const [open, setOpen] = useState(false);
  const pref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;
  const setShelved = useLexi((s) => s.setShelved);
  const meta = LANGUAGE_META[entry.lang];

  const headword = displayWord(entry, pref);
  const reading = displayReading(entry, pref);
  const headFont = displayUsesCjk(entry, pref) ? meta.fontClass : "";
  const shelved = progress?.shelved ?? false;

  const stageText = !progress ? "NOT COLLECTED" : shelved ? "ON THE SHELF" : "IN ROTATION";
  const stageClass = shelved
    ? "bg-[rgba(26,11,36,0.24)] text-[#1a0b24]"
    : "bg-[rgba(26,11,36,0.12)] text-[#1a0b24]";

  const fill = blockIndex !== undefined ? BLOCKS[blockIndex % BLOCKS.length] : "block-pink";

  return (
    <div className={clsx("overflow-hidden", fill)} style={{ border: "3px solid var(--outline)" }}>
      {/* header — dark text on a bright pastel block (high contrast) */}
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 p-4 text-left">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <span className={clsx("text-xl font-bold", headFont)}>{headword}</span>
            {reading && <span className={clsx("truncate text-xs opacity-70", meta.fontClass)}>{reading}</span>}
          </div>
          <p className="mt-0.5 truncate text-sm opacity-80">{entry.meaning}</p>
        </div>
        <span className={clsx("display shrink-0 px-2 py-1 text-[8px] leading-none", stageClass)}>{stageText}</span>
        <span className={clsx("opacity-70 transition-transform", open && "rotate-180")} aria-hidden>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      {/* detail — dark panel, light text (fixes the dark-on-dark tokens) */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          >
            <div
              className="bg-void-2 px-4 py-4 text-ink"
              style={
                {
                  borderTop: "3px solid var(--outline)",
                  // the pastel header set --ink dark; reset to light for the dark detail panel
                  "--ink": "#fdf2ff",
                  "--ink-dim": "rgba(253,242,255,0.72)",
                  "--ink-faint": "rgba(253,242,255,0.5)",
                  "--brand-a": "#ff6bc1",
                } as React.CSSProperties
              }
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className={clsx("text-[15px] leading-relaxed text-ink", meta.fontClass)}>{entry.example.text}</p>
                  <p className="mt-1 text-sm text-ink-dim">{entry.example.translation}</p>
                </div>
                <AudioButton text={entry.example.text} lang={entry.lang} size="sm" slowToggle={false} />
              </div>

              <div className="mt-3 flex flex-wrap gap-1.5">
                {entry.example.tokens
                  .filter((t) => t.gloss)
                  .map((t, i) => (
                    <span key={i} className={clsx("tint px-2.5 py-1 text-xs text-ink", meta.fontClass)} style={{ border: "2px solid var(--glass-border-soft)" }}>
                      <span className="font-bold">{t.surface}</span>
                      {t.reading && t.reading !== t.surface && <span className="ml-1 text-ink-faint">{t.reading}</span>}
                      <span className="ml-1.5 text-ink-faint">· {t.gloss}</span>
                    </span>
                  ))}
              </div>

              <div className="mt-3 flex items-center gap-2">
                <AudioButton text={entry.headword} lang={entry.lang} size="sm" slowToggle={false} />
                <span className="text-xs text-ink-faint">
                  #{entry.freqRank} · {entry.pos}
                  {progress?.difficult && <span className="ml-2 font-bold text-bad">· tricky</span>}
                </span>
              </div>

              {/* shelve control */}
              {progress && (
                <button
                  onClick={() => setShelved(entry.id, !shelved)}
                  aria-pressed={shelved}
                  className={clsx(
                    "pressable display mt-3 w-full px-3 py-2 text-[9px] leading-relaxed",
                    shelved ? "card-accent" : "glass text-ink-dim hover:text-ink"
                  )}
                >
                  {shelved ? "↩ TAKE OFF SHELF · BACK IN GAMES" : "📦 SHELVE IT · HIDE FROM GAMES"}
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
