"use client";

import { Language } from "@/lib/types";
import { useLexi } from "@/lib/store";
import { DEFAULT_SCRIPT } from "@/lib/types";
import { clsx } from "@/lib/clsx";

/**
 * Compact pixel segmented control for choosing how target words display.
 * Renders nothing for French (single script). Reads/writes the store, so
 * the choice is remembered and applies everywhere words are shown.
 */

const OPTIONS: Record<Exclude<Language, "fr">, { key: string; label: string }[]> = {
  ja: [
    { key: "kanji", label: "漢字" },
    { key: "kana", label: "かな" },
    { key: "romaji", label: "Aa" },
  ],
  zh: [
    { key: "hanzi", label: "汉字" },
    { key: "pinyin", label: "pīn" },
  ],
};

export function ScriptToggle({ lang, size = "md" }: { lang: Language; size?: "sm" | "md" }) {
  const pref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;
  const setScriptPref = useLexi((s) => s.setScriptPref);

  if (lang === "fr") return null;
  const opts = OPTIONS[lang];
  const current = lang === "ja" ? pref.ja : pref.zh;
  const pad = size === "sm" ? "px-2 py-1 text-[9px]" : "px-2.5 py-1.5 text-[10px]";

  return (
    <div
      role="radiogroup"
      aria-label="Script"
      className="inline-flex items-center gap-0.5 bg-glass p-0.5"
      style={
        {
          border: "3px solid var(--outline)",
          // this control keeps its own dark glass background even on bright
          // cards (which remap the ink and brand vars to dark) — pin light
          // ink and hot-pink brand so neither state goes dark-on-dark
          "--ink": "#fdf2ff",
          "--ink-dim": "rgba(253,242,255,0.72)",
          "--ink-faint": "rgba(253,242,255,0.5)",
          "--brand-a": "#ff6bc1",
        } as React.CSSProperties
      }
    >
      {opts.map((o) => {
        const active = current === o.key;
        return (
          <button
            key={o.key}
            role="radio"
            aria-checked={active}
            onClick={() => setScriptPref(lang === "ja" ? { ja: o.key as never } : { zh: o.key as never })}
            className={clsx(
              "pressable font-ja leading-none",
              pad,
              active ? "card-accent" : "text-ink-faint hover:text-ink"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
