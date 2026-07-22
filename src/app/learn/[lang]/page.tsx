"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { AudioButton } from "@/components/AudioButton";
import { SketchCanvas } from "@/components/SketchCanvas";
import { useRequireOnboarding } from "@/lib/hooks";
import { useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import {
  DEFAULT_SCRIPT,
  displayReading,
  displayUsesCjk,
  displayWord,
  Language,
  LANGUAGE_META,
  LANGUAGES,
  SentenceToken,
  VocabEntry,
} from "@/lib/types";
import { saveSketch } from "@/lib/sketches";
import { speak, sfx } from "@/lib/audio";
import { clsx, fitWordClass } from "@/lib/clsx";
import { Mascot } from "@/components/Mascot";
import { ScriptToggle } from "@/components/ScriptToggle";

export default function LearnFlow() {
  const params = useParams<{ lang: string }>();
  const ready = useRequireOnboarding();
  const hydrated = useLexi((s) => s.hydrated);
  const lang = params.lang as Language;

  // every word not yet collected, in curated order — browse at your own pace.
  // waits for store rehydration, then freezes for the session so words don't
  // shift underfoot while collecting
  const queue = useMemo(() => {
    if (!hydrated || !LANGUAGES.includes(lang)) return [];
    const { progress } = useLexi.getState();
    return entriesForLang(lang).filter((e) => !progress[e.id]);
  }, [lang, hydrated]);

  const [index, setIndex] = useState(0);
  const [added, setAdded] = useState(0);
  const [known, setKnown] = useState(0);
  const [finished, setFinished] = useState(false);

  if (!ready || !LANGUAGES.includes(lang)) return null;
  const meta = LANGUAGE_META[lang];
  const exhausted = index >= queue.length;

  if (finished || exhausted) {
    return (
      <AppShell accentClass={meta.accentClass}>
        <SessionDone lang={lang} added={added} known={known} exhausted={exhausted && queue.length > 0} empty={queue.length === 0} />
      </AppShell>
    );
  }

  const entry = queue[index];
  const advance = () => setIndex((i) => i + 1);

  return (
    <AppShell accentClass={meta.accentClass} tabs={false}>
      <PageHeader
        title="New words"
        subtitle={`${meta.name} · word ${entry.freqRank} of ${entriesForLang(lang).length}`}
        backHref="/home"
        right={
          (added > 0 || known > 0) ? (
            <span className="rounded-full border-[1.5px] border-glass-border bg-glass px-3 py-1.5 text-xs font-bold text-brand-a">
              +{added + known} today
            </span>
          ) : undefined
        }
      />

      <AnimatePresence mode="wait">
        <WordIntro
          key={entry.id}
          entry={entry}
          onAdded={() => {
            setAdded((n) => n + 1);
            advance();
          }}
          onKnown={() => {
            setKnown((n) => n + 1);
            advance();
          }}
        />
      </AnimatePresence>

      {/* always-there exit */}
      <div className="mt-6 pb-8">
        <GlowButton variant="glass" full size="lg" onClick={() => setFinished(true)}>
          Finish for now
        </GlowButton>
      </div>
    </AppShell>
  );
}

/* ── single word ────────────────────────────────────────────── */

function WordIntro({
  entry,
  onAdded,
  onKnown,
}: {
  entry: VocabEntry;
  onAdded: () => void;
  onKnown: () => void;
}) {
  const learnWord = useLexi((s) => s.learnWord);
  const knowWord = useLexi((s) => s.knowWord);
  const markSketched = useLexi((s) => s.markSketched);
  const pref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;
  const [drawing, setDrawing] = useState(false);
  const meta = LANGUAGE_META[entry.lang];
  const headword = displayWord(entry, pref);
  const headCjk = displayUsesCjk(entry, pref);
  const headFont = headCjk ? meta.fontClass : "";
  const reading = displayReading(entry, pref);

  const add = () => {
    learnWord(entry);
    sfx.correct();
    onAdded();
  };

  const alreadyKnow = () => {
    knowWord(entry);
    sfx.pop();
    onKnown();
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 60 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -60 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* word card — the "product" */}
      <GlassCard bright glow className="relative overflow-hidden p-7 text-center">
        <div className="flex items-center justify-between">
          <p className="display text-[9px] uppercase tracking-[0.2em] text-brand-a">
            № {entry.freqRank} · {entry.pos}
          </p>
          <ScriptToggle lang={entry.lang} size="sm" />
        </div>
        <motion.h2
          initial={{ opacity: 0, scale: 0.9, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ delay: 0.1, type: "spring", stiffness: 220, damping: 20 }}
          className={clsx("mt-3 font-bold leading-tight break-words", fitWordClass(headword, headCjk), headFont)}
        >
          {headword}
        </motion.h2>
        {reading && <p className={clsx("mt-2 text-lg opacity-70", meta.fontClass)}>{reading}</p>}
        <p className="mt-3 text-2xl font-bold text-brand-a">{entry.meaning}</p>
        <div className="mt-4 flex justify-center">
          <AudioButton text={entry.headword} lang={entry.lang} size="lg" />
        </div>
      </GlassCard>

      {/* sentence */}
      <div className="mt-4">
        <SentenceCard entry={entry} />
      </div>

      {/* actions */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <GlowButton variant="glass" size="lg" onClick={alreadyKnow}>
          Already know →
        </GlowButton>
        <GlowButton size="lg" onClick={add}>
          Collect it ✓
        </GlowButton>
      </div>
      <p className="mt-2 px-1 text-center text-xs text-ink-faint">
        “Already know” parks it on the shelf — collected, but kept out of the games.
      </p>
      <button
        onClick={() => setDrawing((d) => !d)}
        aria-expanded={drawing}
        className="pressable mt-2 w-full rounded-full px-4 py-2.5 text-center text-sm font-bold text-ink-faint hover:text-brand-a"
      >
        {drawing ? "Hide the doodle pad" : "✏️ Doodle a memory hint first"}
      </button>

      <AnimatePresence>
        {drawing && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="pt-2">
              <SketchCanvas
                onSave={async (blob) => {
                  await saveSketch(entry.id, blob);
                  markSketched(entry.id);
                  add();
                }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/* ── example sentence with tappable tokens ──────────────────── */

function SentenceCard({ entry }: { entry: VocabEntry }) {
  const [selected, setSelected] = useState<SentenceToken | null>(null);
  const meta = LANGUAGE_META[entry.lang];

  return (
    <GlassCard className="p-5">
      <div className="flex items-start justify-between gap-3">
        <p className={clsx("flex flex-wrap items-baseline gap-x-1 gap-y-1.5 text-xl leading-relaxed", meta.fontClass)}>
          {entry.example.tokens.map((t, i) =>
            t.gloss ? (
              <button
                key={i}
                onClick={() => {
                  setSelected(selected === t ? null : t);
                  void speak(t.surface, entry.lang);
                }}
                className={clsx(
                  "rounded-lg px-1 py-0.5 font-medium transition-colors",
                  selected === t ? "card-accent" : "hover:bg-[var(--block-pink)]"
                )}
              >
                {t.surface}
              </button>
            ) : (
              <span key={i} className="text-ink-dim">
                {t.surface}
              </span>
            )
          )}
        </p>
        <AudioButton text={entry.example.text} lang={entry.lang} size="sm" slowToggle />
      </div>
      <p className="mt-2 text-sm text-ink-faint">{entry.example.translation}</p>
      <AnimatePresence>
        {selected && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.25 }}
          >
            <div className="mt-3 flex items-center gap-3 rounded-2xl tint px-4 py-3">
              <span className={clsx("text-xl font-bold", meta.fontClass)}>{selected.surface}</span>
              <span className="min-w-0 flex-1 text-sm text-ink-dim">
                {selected.reading && selected.reading !== selected.surface && (
                  <span className={clsx("mr-2 text-ink-faint", meta.fontClass)}>{selected.reading}</span>
                )}
                {selected.gloss}
              </span>
              <AudioButton text={selected.surface} lang={entry.lang} size="sm" slowToggle={false} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
      <p className="mt-3 px-1 text-[11px] text-ink-faint">Tap any word to inspect it</p>
    </GlassCard>
  );
}

/* ── session summary ────────────────────────────────────────── */

function SessionDone({
  lang,
  added,
  known,
  exhausted,
  empty,
}: {
  lang: Language;
  added: number;
  known: number;
  exhausted: boolean;
  empty: boolean;
}) {
  const meta = LANGUAGE_META[lang];
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-24 text-center">
      <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16 }}>
        <Mascot pose={empty || exhausted ? "cheer" : "happy"} size={84} />
      </motion.div>
      <h1 className="display mt-6 text-lg text-brand-a">{empty ? "SHELF COMPLETE!" : "NICE HAUL!"}</h1>
      <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
        {empty
          ? `Every available ${meta.name} word is already in your collection. Practice keeps them shiny.`
          : `${added + known} ${added + known === 1 ? "word" : "words"} this visit — ${added} to learn, ${known} you already knew.`}
      </p>
      <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
        <Link href={`/review/${lang}`}>
          <GlowButton full size="lg">
            Practice them
          </GlowButton>
        </Link>
        <Link href="/collection">
          <GlowButton full variant="glass">
            See your shelf
          </GlowButton>
        </Link>
        <Link href="/home">
          <GlowButton full variant="ghost">
            Back home
          </GlowButton>
        </Link>
      </div>
    </div>
  );
}
