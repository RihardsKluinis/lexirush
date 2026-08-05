"use client";

import { useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AudioButton } from "./AudioButton";
import { exampleSentencesFor } from "@/lib/exampleSentences";
import { speak } from "@/lib/audio";
import { clsx } from "@/lib/clsx";
import { LANGUAGE_META, type SentenceToken, type VocabEntry } from "@/lib/types";

export function ExampleSentences({ entry, compact = false }: { entry: VocabEntry; compact?: boolean }) {
  const examples = useMemo(() => exampleSentencesFor(entry), [entry]);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<{ token: SentenceToken; exampleIndex: number } | null>(null);
  const meta = LANGUAGE_META[entry.lang];

  const goTo = (next: number) => {
    const target = Math.max(0, Math.min(examples.length - 1, next));
    setIndex(target);
    setSelected(null);
    viewportRef.current?.scrollTo({ left: viewportRef.current.clientWidth * target, behavior: "smooth" });
  };

  return (
    <section aria-label={`Example sentences for ${entry.headword}`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="display text-[9px] uppercase tracking-[0.15em] text-ink-faint">Examples</p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Previous example" className="pressable rounded-full px-2.5 py-1 text-sm disabled:opacity-30">←</button>
          <span className="min-w-10 text-center text-xs font-bold text-ink-dim">{index + 1}/{examples.length}</span>
          <button type="button" onClick={() => goTo(index + 1)} disabled={index === examples.length - 1} aria-label="Next example" className="pressable rounded-full px-2.5 py-1 text-sm disabled:opacity-30">→</button>
        </div>
      </div>

      <div
        ref={viewportRef}
        onScroll={(event) => {
          const width = event.currentTarget.clientWidth;
          if (width > 0) setIndex(Math.round(event.currentTarget.scrollLeft / width));
        }}
        className="flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
      >
        {examples.map((example, exampleIndex) => (
          <article key={example.text} className={clsx("min-w-full snap-center rounded-2xl tint", compact ? "p-3" : "p-4")}>
            <div className="flex items-start justify-between gap-3">
              {example.tokens.length > 0 ? (
                <p className={clsx("flex flex-wrap items-baseline gap-x-1 gap-y-1.5 leading-relaxed", compact ? "text-[15px]" : "text-xl", meta.fontClass)}>
                  {example.tokens.map((token, tokenIndex) => token.gloss ? (
                    <button
                      type="button"
                      key={tokenIndex}
                      onClick={() => {
                        setSelected(selected?.token === token ? null : { token, exampleIndex });
                        // ja: speak the token's contextual kana reading — 何 is
                        // なん in「何ですか」even though the word alone is なに
                        void speak(entry.lang === "ja" && token.reading ? token.reading : token.surface, entry.lang);
                      }}
                      className={clsx("rounded-lg px-1 py-0.5 font-medium transition-colors", selected?.token === token ? "card-accent" : "hover:bg-[var(--block-pink)]")}
                    >
                      {token.surface}
                    </button>
                  ) : <span key={tokenIndex} className="text-ink-dim">{token.surface}</span>)}
                </p>
              ) : (
                <p className={clsx("font-medium leading-relaxed", compact ? "text-[15px]" : "text-xl", meta.fontClass)}>{example.text}</p>
              )}
              <AudioButton text={example.text} lang={entry.lang} size="sm" slowToggle={!compact} />
            </div>
            <p className={clsx("mt-2 text-ink-dim", compact ? "text-xs" : "text-sm")}>{example.translation}</p>

            <AnimatePresence>
              {selected?.exampleIndex === exampleIndex && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
                  <div className="mt-3 flex items-center gap-3 rounded-xl bg-glass-strong px-3 py-2">
                    <span className={clsx("font-bold text-ink", meta.fontClass)}>{selected.token.surface}</span>
                    <span className="min-w-0 flex-1 text-xs text-ink-dim">
                      {selected.token.reading && selected.token.reading !== selected.token.surface && <span className="mr-2 text-ink-faint">{selected.token.reading}</span>}
                      {selected.token.gloss}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </article>
        ))}
      </div>
      <p className="mt-2 text-center text-[11px] text-ink-faint">Tap each word for its meaning · swipe sideways for more</p>
    </section>
  );
}
