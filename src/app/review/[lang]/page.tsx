"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { AudioButton } from "@/components/AudioButton";
import { ExampleSentences } from "@/components/ExampleSentences";
import { useRequireOnboarding } from "@/lib/hooks";
import { dueWords, isActiveLearningWord, useLexi } from "@/lib/store";
import { distractors, getEntry } from "@/data/vocab";
import {
  DEFAULT_SCRIPT,
  displayUsesCjk,
  displayWord,
  Language,
  LANGUAGE_META,
  LANGUAGES,
  ReviewMode,
  VocabEntry,
  WordProgress,
} from "@/lib/types";
import { intervalLabel } from "@/lib/srs";
import { checkEnglish, checkTarget, inputHint } from "@/lib/answers";
import { getHint } from "@/lib/sketches";
import { speak, sfx } from "@/lib/audio";
import { shuffled } from "@/lib/random";
import { clsx, fitWordClass } from "@/lib/clsx";

const SESSION_CAP = 15;
const PRACTICE_SESSION_VERSION = 1;

interface CardSpec {
  entry: VocabEntry;
  mode: ReviewMode;
}

type PracticeOption = "sound" | "english-to-language" | "language-to-english" | "write";

interface StoredPracticeSession {
  version: number;
  cards: Array<{ entryId: string; mode: ReviewMode }>;
  index: number;
  results: boolean[];
  choosingModes: boolean;
  practiceOptions: Record<PracticeOption, boolean>;
}

const DEFAULT_PRACTICE_OPTIONS: Record<PracticeOption, boolean> = {
  sound: true,
  "english-to-language": true,
  "language-to-english": true,
  write: true,
};

function practiceSessionKey(lang: Language): string {
  return `lexirush:practice-session:${lang}`;
}

const PRACTICE_OPTIONS: Array<{ id: PracticeOption; title: string; detail: string }> = [
  { id: "sound", title: "Sound → English", detail: "Listen and choose the correct English meaning." },
  { id: "english-to-language", title: "English → language", detail: "Read the English meaning and choose the translated word." },
  { id: "language-to-english", title: "Language → English", detail: "Read the word and choose its English meaning." },
  { id: "write", title: "Write it yourself", detail: "Type either the English meaning or the translated word." },
];

export default function ReviewSession() {
  const params = useParams<{ lang: string }>();
  const ready = useRequireOnboarding();
  const lang = params.lang as Language;
  const allProgress = useLexi((s) => s.progress);

  // freeze the queue at mount
  const [cards, setCards] = useState<CardSpec[]>([]);
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<boolean[]>([]);
  const [choosingModes, setChoosingModes] = useState(true);
  const [practiceOptions, setPracticeOptions] = useState<Record<PracticeOption, boolean>>(DEFAULT_PRACTICE_OPTIONS);
  const [sessionReady, setSessionReady] = useState(false);
  const [sessionLanguage, setSessionLanguage] = useState(lang);

  const hydrated = useLexi((s) => s.hydrated);

  useEffect(() => {
    if (!hydrated || !LANGUAGES.includes(lang)) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      let restoredCards: CardSpec[] = [];
      let restoredIndex = 0;
      let restoredResults: boolean[] = [];
      let restoredChoosingModes = true;
      let restoredOptions = DEFAULT_PRACTICE_OPTIONS;
      try {
        const raw = sessionStorage.getItem(practiceSessionKey(lang));
        if (raw) {
          const saved = JSON.parse(raw) as StoredPracticeSession;
          if (saved.version === PRACTICE_SESSION_VERSION && Array.isArray(saved.cards)) {
            restoredCards = saved.cards.flatMap(({ entryId, mode }) => {
              const entry = getEntry(entryId);
              return entry && entry.lang === lang ? [{ entry, mode }] : [];
            });
            if (restoredCards.length > 0) {
              restoredIndex = Math.min(Math.max(0, saved.index), restoredCards.length);
              restoredResults = Array.isArray(saved.results) ? saved.results.slice(0, restoredCards.length) : [];
              restoredChoosingModes = Boolean(saved.choosingModes);
            }
            if (saved.practiceOptions) {
              restoredOptions = { ...DEFAULT_PRACTICE_OPTIONS, ...saved.practiceOptions };
            }
          }
        }
      } catch {
        sessionStorage.removeItem(practiceSessionKey(lang));
      } finally {
        setCards(restoredCards);
        setIndex(restoredIndex);
        setResults(restoredResults);
        setChoosingModes(restoredChoosingModes);
        setPracticeOptions(restoredOptions);
        setSessionLanguage(lang);
        setSessionReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hydrated, lang]);

  useEffect(() => {
    if (!sessionReady || sessionLanguage !== lang) return;
    const snapshot: StoredPracticeSession = {
      version: PRACTICE_SESSION_VERSION,
      cards: cards.map(({ entry, mode }) => ({ entryId: entry.id, mode })),
      index,
      results,
      choosingModes,
      practiceOptions,
    };
    sessionStorage.setItem(practiceSessionKey(lang), JSON.stringify(snapshot));
  }, [cards, choosingModes, index, lang, practiceOptions, results, sessionLanguage, sessionReady]);

  const enabledModes = (): ReviewMode[] => {
    const modes: ReviewMode[] = [];
    if (practiceOptions.sound) modes.push("audio-identify");
    if (practiceOptions["english-to-language"]) modes.push("mc-english-to-target");
    if (practiceOptions["language-to-english"]) modes.push("mc-target-to-english");
    if (practiceOptions.write) modes.push("type-target-to-english", "type-english-to-target");
    return modes;
  };

  const buildSpecs = (list: WordProgress[], modes: ReviewMode[]): CardSpec[] => {
    const specs: CardSpec[] = [];
    for (const p of list) {
      const entry = getEntry(p.wordId);
      if (!entry) continue;
      const mode = modes[Math.floor(Math.random() * modes.length)];
      if (mode) specs.push({ entry, mode });
    }
    return specs;
  };

  /* practice never closes: sample the whole collection when nothing is due */
  const freeQueue = (): WordProgress[] => {
    const { progress } = useLexi.getState();
    const active = Object.values(progress).filter((p) => p.lang === lang && isActiveLearningWord(p));
    return shuffled(active).slice(0, SESSION_CAP);
  };

  const startSession = (freeOnly = false) => {
    const modes = enabledModes();
    if (modes.length === 0) return;
    const { progress } = useLexi.getState();
    const due = freeOnly ? [] : dueWords(progress, lang).slice(0, SESSION_CAP);
    const specs = buildSpecs(due.length > 0 ? due : freeQueue(), modes);
    setCards(specs);
    setIndex(0);
    setResults([]);
    setChoosingModes(false);
  };

  if (!ready || !LANGUAGES.includes(lang)) return null;
  const meta = LANGUAGE_META[lang];

  if (!hydrated || !sessionReady || sessionLanguage !== lang) {
    return (
      <AppShell accentClass={meta.accentClass} tabs={false} scriptLang={lang}>
        <div className="mt-10 space-y-4">
          <div className="skeleton h-40 rounded-[28px]" />
          <div className="skeleton h-14 rounded-full" />
        </div>
      </AppShell>
    );
  }

  if (choosingModes) {
    const active = Object.values(allProgress).filter((p) => p.lang === lang && isActiveLearningWord(p));
    const due = dueWords(allProgress, lang).length;
    const selectedCount = Object.values(practiceOptions).filter(Boolean).length;
    return (
      <PracticeSetup
        lang={lang}
        activeCount={active.length}
        dueCount={due}
        options={practiceOptions}
        onToggle={(id) => setPracticeOptions((current) => ({ ...current, [id]: !current[id] }))}
        onStart={() => startSession()}
        canStart={active.length > 0 && selectedCount > 0}
      />
    );
  }

  if (cards.length === 0) {
    return (
      <AppShell accentClass={meta.accentClass} scriptLang={lang}>
        <EmptyReview lang={lang} collected={collectedForLang(lang)} onPractice={() => startSession(true)} />
      </AppShell>
    );
  }

  if (index >= cards.length) {
    const correct = results.filter(Boolean).length;
    return (
      <AppShell accentClass={meta.accentClass} scriptLang={lang}>
        <Summary
          lang={lang}
          correct={correct}
          total={results.length}
          onAgain={() => {
            sessionStorage.removeItem(practiceSessionKey(lang));
            setCards([]);
            setIndex(0);
            setResults([]);
            setChoosingModes(true);
          }}
        />
      </AppShell>
    );
  }

  const card = cards[index];

  return (
    <AppShell accentClass={meta.accentClass} tabs={false} scriptLang={lang}>
      <PageHeader
        title="Practice"
        subtitle={`${index + 1} of ${cards.length} · ${meta.name}`}
        backHref="/home"
        right={
          <span className="glass rounded-full px-3 py-1.5 text-xs font-bold text-ink-dim">
            {results.filter(Boolean).length} ✓
          </span>
        }
      />
      <div className="mb-4 h-1.5 overflow-hidden rounded-full tint">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{
            width: `${(index / cards.length) * 100}%`,
            background: "linear-gradient(90deg, var(--acc-a), var(--acc-b))",
          }}
        />
      </div>
      <AnimatePresence mode="wait">
        <ReviewCard
          key={`${card.entry.id}-${index}`}
          spec={card}
          onDone={(ok) => {
            setResults((r) => [...r, ok]);
            setIndex((i) => i + 1);
          }}
        />
      </AnimatePresence>
    </AppShell>
  );
}

/* ── one review card ────────────────────────────────────────── */

function ReviewCard({ spec, onDone }: { spec: CardSpec; onDone: (correct: boolean) => void }) {
  const { entry } = spec;
  const applyReview = useLexi((s) => s.applyReview);
  const setDifficult = useLexi((s) => s.setDifficult);
  const progress = useLexi((s) => s.progress[entry.id]);
  const meta = LANGUAGE_META[entry.lang];

  const startedAt = useRef(0);
  const [answered, setAnswered] = useState<null | { correct: boolean; given: string }>(null);
  const [difficult, setDifficultLocal] = useState(progress?.difficult ?? false);
  const [sketchUrl, setSketchUrl] = useState<string | null>(null);
  const [hintText, setHintText] = useState("");
  const [showHint, setShowHint] = useState(true);

  useEffect(() => {
    startedAt.current = Date.now();
  }, []);

  // effective mode: cloze needs the headword to appear in the sentence
  const mode: ReviewMode = useMemo(() => {
    if (spec.mode === "cloze" && !clozeParts(entry)) return "mc-target-to-english";
    return spec.mode;
  }, [spec.mode, entry]);

  const usesSketch = mode === "sketch-to-english" || mode === "sketch-to-target";

  // memory hints surface in every mode: the sketch prompt modes need it as
  // the question, the flashcard shows it as a hint, and the feedback panel
  // shows it as a reminder — so always try to load it
  useEffect(() => {
    let url: string | null = null;
    void getHint(entry.id).then((hint) => {
      if (hint?.image) {
        url = URL.createObjectURL(hint.image);
        setSketchUrl(url);
      }
      if (hint?.text) setHintText(hint.text);
    });
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [entry.id]);

  useEffect(() => {
    if (mode === "audio-identify") {
      const t = setTimeout(() => void speak(entry.headword, entry.lang), 450);
      return () => clearTimeout(t);
    }
  }, [mode, entry]);

  const submit = (given: string, correct: boolean) => {
    if (answered) return;
    setAnswered({ correct, given });
    if (correct) sfx.correct();
    else sfx.wrong();
  };

  const finish = (confidence: 0 | 1 | 2) => {
    if (!answered) return;
    applyReview({
      wordId: entry.id,
      mode,
      correct: answered.correct,
      responseMs: Date.now() - startedAt.current,
      confidence,
      at: Date.now(),
    });
    onDone(answered.correct);
  };

  // memory-card mode has its own flip-and-rate flow (no answer input)
  const grade = (correct: boolean, confidence: 0 | 1 | 2) => {
    applyReview({
      wordId: entry.id,
      mode,
      correct,
      responseMs: Date.now() - startedAt.current,
      confidence,
      at: Date.now(),
    });
    onDone(correct);
  };

  const hasHint = Boolean(sketchUrl || hintText);

  if (mode === "flashcard") {
    return <Flashcard entry={entry} sketchUrl={sketchUrl} hintText={hintText} showHint={showHint} onToggleHint={() => setShowHint((v) => !v)} onGrade={grade} />;
  }

  return (
    <motion.div
      initial={{ opacity: 0, x: 50 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -50 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      <Prompt mode={mode} entry={entry} sketchUrl={sketchUrl} hintText={hintText} showHint={showHint} onToggleHint={() => setShowHint((v) => !v)} />
      <div className="mt-4">
        <AnswerArea
          mode={mode}
          entry={entry}
          disabled={Boolean(answered)}
          revealMeanings={Boolean(answered)}
          onSubmit={submit}
        />
      </div>

      {/* feedback */}
      <AnimatePresence>
        {answered && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="mt-4"
          >
            <GlassCard className={clsx("p-5", answered.correct ? "edge-glow" : "border-bad/40")}>
              <div className="flex items-center gap-3">
                <span
                  className={clsx(
                    "flex h-10 w-10 items-center justify-center rounded-full text-lg",
                    answered.correct ? "bg-good/15 text-good" : "bg-bad/15 text-bad"
                  )}
                >
                  {answered.correct ? "✓" : "✗"}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="display text-[11px]">
                    {answered.correct ? "Correct!" : "Not quite"}
                  </p>
                  <p className={clsx("text-sm text-ink-dim", meta.fontClass)}>
                    <span className="font-bold text-ink">{entry.headword}</span>
                    {readingInline(entry) && <span className="ml-2 text-ink-faint">{readingInline(entry)}</span>}
                    <span className="ml-2">— {entry.meaning}</span>
                  </p>
                </div>
                <AudioButton text={entry.headword} lang={entry.lang} size="sm" slowToggle={false} />
              </div>

              {!answered.correct && (
                <div className="mt-3 rounded-2xl tint px-3 py-3">
                  <ExampleSentences entry={entry} compact />
                </div>
              )}

              {/* the learner's own memory hint, when one exists and wasn't already the prompt */}
              {showHint && hasHint && !usesSketch && (
                <div className="mt-4 rounded-2xl border-[3px] border-brand-a bg-glass-strong p-4 edge-glow">
                  <p className="display mb-3 text-[10px] text-brand-a">✏️ YOUR MEMORY HINT</p>
                  {sketchUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={sketchUrl} alt="Your memory hint drawing" className="h-44 w-full rounded-xl bg-void-2 object-contain" />
                  )}
                  {hintText && <p className="mt-3 whitespace-pre-wrap text-base font-semibold leading-relaxed text-ink">{hintText}</p>}
                </div>
              )}

              <div className="mt-4 flex items-center gap-2">
                <button
                  onClick={() => {
                    setDifficult(entry.id, !difficult);
                    setDifficultLocal(!difficult);
                  }}
                  aria-pressed={difficult}
                  className={clsx(
                    "pressable rounded-full px-4 py-2 text-xs font-bold",
                    difficult ? "bg-bad/20 text-bad" : "glass text-ink-faint hover:text-ink-dim"
                  )}
                >
                  {difficult ? "★ Difficult" : "☆ Mark difficult"}
                </button>
                <span className="flex-1" />
              </div>

              {answered.correct ? (
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <ConfidenceBtn label="Hard" sub={nextIn(0)} onClick={() => finish(0)} />
                  <ConfidenceBtn label="Good" sub={nextIn(1)} onClick={() => finish(1)} primary />
                  <ConfidenceBtn label="Easy" sub={nextIn(2)} onClick={() => finish(2)} />
                </div>
              ) : (
                <GlowButton full className="mt-3" onClick={() => finish(0)}>
                  Got it — continue
                </GlowButton>
              )}
            </GlassCard>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );

  function nextIn(confidence: 0 | 1 | 2): string {
    if (!progress) return "";
    // approximate preview of next interval
    const base = progress.stage === "learning" ? 240 : progress.intervalMin * progress.ease;
    const mul = confidence === 0 ? 0.6 : confidence === 2 ? 1.35 : 1;
    return `~${intervalLabel(Math.max(10, Math.round(base * mul)))}`;
  }
}

function ConfidenceBtn({ label, sub, onClick, primary }: { label: string; sub: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "pressable rounded-2xl px-3 py-3 text-center",
        primary ? "card-accent" : "glass text-ink hover:bg-[var(--block-pink)]"
      )}
    >
      <span className="display block text-[10px]">{label}</span>
      <span className={clsx("mt-0.5 block text-[10px]", primary ? "opacity-70" : "text-ink-faint")}>{sub}</span>
    </button>
  );
}

/* ── memory card (flashcard) ────────────────────────────────── */

function Flashcard({
  entry,
  sketchUrl,
  hintText,
  showHint,
  onToggleHint,
  onGrade,
}: {
  entry: VocabEntry;
  sketchUrl: string | null;
  hintText: string;
  showHint: boolean;
  onToggleHint: () => void;
  onGrade: (correct: boolean, confidence: 0 | 1 | 2) => void;
}) {
  const meta = LANGUAGE_META[entry.lang];
  const pref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;
  const shown = displayWord(entry, pref);
  const shownCjk = displayUsesCjk(entry, pref);
  const reading = readingInline(entry);
  const [flipped, setFlipped] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, x: 50 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -50 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
    >
      <p className="display mb-3 text-center text-[10px] uppercase tracking-[0.2em] text-ink-faint">
        {flipped ? "Did you remember it?" : "Memory card · flip to check"}
      </p>

      {/* plain div (not a button) so the AudioButton inside stays valid;
          the accessible reveal control is the "Show answer" button below */}
      <div
        onClick={() => !flipped && setFlipped(true)}
        className={clsx("relative", !flipped && "cursor-pointer")}
      >
        <GlassCard bright className="relative overflow-hidden p-7 text-center">
          <p className={clsx("font-bold leading-tight break-words", fitWordClass(shown, shownCjk), shownCjk && meta.fontClass)}>
            {shown}
          </p>
          {reading && <p className={clsx("mt-2 text-lg opacity-70", meta.fontClass)}>{reading}</p>}
          {showHint && (sketchUrl || hintText) && (
            <div className="mx-auto mt-5 max-w-sm rounded-2xl border-[3px] border-brand-a bg-glass-strong p-3 edge-glow">
              <p className="display mb-2 text-[10px] uppercase text-brand-a">✏️ Your memory hint</p>
              {sketchUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sketchUrl} alt="Your memory hint drawing" className="h-44 w-full rounded-xl bg-void-2 object-contain" />
              )}
              {hintText && <p className="mt-3 whitespace-pre-wrap text-base font-semibold leading-relaxed text-ink">{hintText}</p>}
            </div>
          )}
          <div className="mt-4 flex justify-center" onClick={(e) => e.stopPropagation()}>
            <AudioButton text={entry.headword} lang={entry.lang} size="lg" />
          </div>

          <AnimatePresence>
            {flipped && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                transition={{ duration: 0.3 }}
              >
                <div className="mt-5 border-t-[3px] border-[var(--outline)] pt-4">
                  <p className="text-2xl font-bold text-brand-a">{entry.meaning}</p>
                  <p className={clsx("mt-3 tint px-3 py-2 text-base leading-snug", meta.fontClass)}>
                    {entry.example.text}
                    <span className="mt-0.5 block text-sm text-ink-faint">{entry.example.translation}</span>
                  </p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </GlassCard>
      </div>

      {!flipped ? (
        <GlowButton full size="lg" className="mt-4" onClick={() => setFlipped(true)}>
          Show answer
        </GlowButton>
      ) : (
        <div className="mt-4 grid grid-cols-3 gap-2">
          <ConfidenceBtn label="Forgot" sub="soon" onClick={() => onGrade(false, 0)} />
          <ConfidenceBtn label="Got it" sub="normal" onClick={() => onGrade(true, 1)} primary />
          <ConfidenceBtn label="Easy" sub="later" onClick={() => onGrade(true, 2)} />
        </div>
      )}
      {(sketchUrl || hintText) && (
        <button type="button" onClick={onToggleHint} aria-pressed={showHint} className="mt-3 w-full text-xs text-ink-faint underline decoration-dotted underline-offset-4">
          {showHint ? "Hide memory hint" : "Show memory hint"}
        </button>
      )}
    </motion.div>
  );
}

/* ── prompts per mode ───────────────────────────────────────── */

function Prompt({ mode, entry, sketchUrl, hintText, showHint, onToggleHint }: { mode: ReviewMode; entry: VocabEntry; sketchUrl: string | null; hintText: string; showHint: boolean; onToggleHint: () => void }) {
  const meta = LANGUAGE_META[entry.lang];
  const pref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;
  const shown = displayWord(entry, pref);
  const shownCjk = displayUsesCjk(entry, pref);
  const shownFont = shownCjk ? meta.fontClass : "";
  const shownSize = fitWordClass(shown, shownCjk, 4);
  const cloze = mode === "cloze" ? clozeParts(entry) : null;

  return (
    <GlassCard bright className="relative overflow-hidden p-6 text-center">
      <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-ink-faint">{modeLabel(mode)}</p>

      {mode === "sketch-to-english" && (
        <>
          <p className={clsx("mt-3 font-bold leading-tight break-words", shownSize, shownFont)}>{shown}</p>
          <SketchFrame url={showHint ? sketchUrl : null} text={showHint ? hintText : ""} />
        </>
      )}

      {mode === "sketch-to-target" && (
        <>
          <p className="mt-3 text-3xl font-bold text-gradient">{entry.meaning}</p>
          <SketchFrame url={showHint ? sketchUrl : null} text={showHint ? hintText : ""} />
        </>
      )}

      {(mode === "mc-target-to-english" || mode === "type-target-to-english") && (
        <div className="mt-3 flex items-center justify-center gap-3">
          <p className={clsx("min-w-0 font-bold leading-tight break-words", shownSize, shownFont)}>{shown}</p>
          <AudioButton text={entry.headword} lang={entry.lang} size="sm" slowToggle={false} />
        </div>
      )}

      {(mode === "mc-english-to-target" || mode === "type-english-to-target") && (
        <p className="mt-3 text-3xl font-bold text-gradient">{entry.meaning}</p>
      )}

      {mode === "audio-identify" && (
        <div className="mt-4 flex flex-col items-center gap-2">
          <AudioButton text={entry.headword} lang={entry.lang} size="lg" />
          <p className="text-xs text-ink-faint">Listen, then pick what you heard</p>
        </div>
      )}

      {mode === "cloze" && cloze && (
        <>
          <button type="button" onClick={() => void speak(entry.example.text, entry.lang)} aria-label="Play example sentence" className={clsx("mt-3 w-full text-xl font-medium leading-relaxed underline decoration-dotted underline-offset-4", meta.fontClass)}>
            {cloze.before}
            <span className="mx-1 inline-block min-w-16 rounded-lg border-b-2 border-dashed border-[rgba(74,23,12,0.4)] px-2 text-transparent select-none">
              ▁▁
            </span>
            {cloze.after}
          </button>
          <p className="mt-2 text-sm text-ink-faint">{entry.example.translation}</p>
        </>
      )}

      {mode === "pronunciation-match" && (
        <p className="mt-3 text-3xl font-bold text-gradient">{promptReading(entry)}</p>
      )}

      {(sketchUrl || hintText) && (
        <button type="button" onClick={onToggleHint} aria-pressed={showHint} className="mt-4 text-xs text-ink-faint underline decoration-dotted underline-offset-4">
          {showHint ? "Hide memory hint" : "Show memory hint"}
        </button>
      )}
    </GlassCard>
  );
}

function SketchFrame({ url, text }: { url: string | null; text: string }) {
  return (
    <div className="mx-auto mt-4 w-full max-w-sm overflow-hidden rounded-2xl border-[3px] border-brand-a bg-glass-strong p-3 edge-glow">
      <p className="display mb-2 text-[10px] text-brand-a">YOUR MEMORY HINT</p>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="Your memory hint drawing" className="h-52 w-full rounded-xl bg-void-2 object-contain" />
      )}
      {text && <p className="mt-3 whitespace-pre-wrap text-base font-semibold leading-relaxed text-ink">{text}</p>}
      {!url && !text && <span className="block py-8 text-xs text-ink-faint">Your memory hint</span>}
    </div>
  );
}

/* ── answer inputs per mode ─────────────────────────────────── */

function AnswerArea({
  mode,
  entry,
  disabled,
  revealMeanings,
  onSubmit,
}: {
  mode: ReviewMode;
  entry: VocabEntry;
  disabled: boolean;
  revealMeanings: boolean;
  onSubmit: (given: string, correct: boolean) => void;
}) {
  if (mode === "sketch-to-english") {
    return <TypeAnswer placeholder="Type the English meaning…" hint="" disabled={disabled} check={(v) => checkEnglish(v, entry.meaning)} onSubmit={onSubmit} />;
  }
  if (mode === "sketch-to-target") {
    return (
      <TypeAnswer
        placeholder={`Type it in ${LANGUAGE_META[entry.lang].name}…`}
        hint={inputHint(entry.lang)}
        disabled={disabled}
        check={(v) => checkTarget(v, entry)}
        onSubmit={onSubmit}
        fontClass={LANGUAGE_META[entry.lang].fontClass}
      />
    );
  }
  if (mode === "type-target-to-english") {
    return <TypeAnswer placeholder="Type the English meaning…" hint="" disabled={disabled} check={(v) => checkEnglish(v, entry.meaning)} onSubmit={onSubmit} />;
  }
  if (mode === "type-english-to-target") {
    return (
      <TypeAnswer
        placeholder={`Type it in ${LANGUAGE_META[entry.lang].name}…`}
        hint={inputHint(entry.lang)}
        disabled={disabled}
        check={(v) => checkTarget(v, entry)}
        onSubmit={onSubmit}
        fontClass={LANGUAGE_META[entry.lang].fontClass}
      />
    );
  }
  return <Choices mode={mode} entry={entry} disabled={disabled} revealMeanings={revealMeanings} onSubmit={onSubmit} />;
}

function TypeAnswer({
  placeholder,
  hint,
  check,
  onSubmit,
  disabled,
  fontClass,
}: {
  placeholder: string;
  hint: string;
  check: (v: string) => boolean;
  onSubmit: (given: string, correct: boolean) => void;
  disabled: boolean;
  fontClass?: string;
}) {
  const [value, setValue] = useState("");
  return (
    <div>
      <div className="flex gap-2">
        <input
          autoFocus
          value={value}
          disabled={disabled}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && value.trim()) onSubmit(value, check(value));
          }}
          placeholder={placeholder}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className={clsx(
            "glass min-w-0 flex-1 rounded-full px-6 py-4 text-base font-semibold text-ink placeholder:text-ink-faint outline-none focus:edge-glow",
            fontClass
          )}
        />
        <GlowButton disabled={disabled || !value.trim()} onClick={() => onSubmit(value, check(value))}>
          Check
        </GlowButton>
      </div>
      {hint && <p className="mt-2 px-2 text-[11px] text-ink-faint">{hint}</p>}
    </div>
  );
}

function Choices({
  mode,
  entry,
  disabled,
  revealMeanings,
  onSubmit,
}: {
  mode: ReviewMode;
  entry: VocabEntry;
  disabled: boolean;
  revealMeanings: boolean;
  onSubmit: (given: string, correct: boolean) => void;
}) {
  const meta = LANGUAGE_META[entry.lang];
  const pref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;
  const [picked, setPicked] = useState<string | null>(null);
  const [explained, setExplained] = useState<string | null>(null);

  const options = useMemo(() => {
    const ds = distractors(entry, 3);
    // cloze keeps the native form (it fills a native-script blank); the
    // pick-the-word mode respects the display preference
    const label = (e: VocabEntry) =>
      mode === "mc-target-to-english" || mode === "audio-identify"
        ? e.meaning
        : mode === "cloze"
          ? clozeLabel(e)
          : displayWord(e, pref);
    const opts = shuffled([entry, ...ds]).map((e) => ({
      key: e.id,
      label: label(e),
      correct: e.id === entry.id,
      entry: e,
    }));
    return opts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry.id, mode, pref.ja, pref.zh]);

  const targetScript =
    mode !== "mc-target-to-english" &&
    mode !== "audio-identify" &&
    !(mode === "mc-english-to-target" && !displayUsesCjk(entry, pref));

  return (
    <div className="grid grid-cols-1 gap-2.5">
      {revealMeanings && (
        <p className="rounded-2xl tint px-4 py-3 text-center text-xs font-semibold text-ink-dim">
          Tap any answer to see the word and its meaning.
        </p>
      )}
      {options.map((o) => {
        const state =
          picked === null ? "idle" : o.correct ? "correct" : picked === o.key ? "wrong" : "dim";
        return (
          <button
            key={o.key}
            disabled={disabled && !revealMeanings}
            onClick={() => {
              if (revealMeanings) {
                setExplained((current) => (current === o.key ? null : o.key));
                return;
              }
              setPicked(o.key);
              onSubmit(o.label, o.correct);
            }}
            className={clsx(
              "pressable rounded-2xl px-5 py-4 text-left text-base font-semibold transition-all duration-300",
              targetScript && meta.fontClass,
              state === "idle" && "glass hover:bg-[var(--block-pink)]",
              state === "correct" && "bg-good/15 border border-good/50 text-good",
              state === "wrong" && "bg-bad/15 border border-bad/50 text-bad",
              state === "dim" && "glass opacity-40"
            )}
          >
            <span className="block">{o.label}</span>
            {revealMeanings && explained === o.key && (
              <span className="mt-2 block border-t border-current/20 pt-2 text-sm font-medium text-ink-dim">
                <span className={clsx("font-bold text-ink", meta.fontClass)}>{displayWord(o.entry, pref)}</span>
                <span className="mx-2">—</span>
                <span>{o.entry.meaning}</span>
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── helpers ────────────────────────────────────────────────── */

function modeLabel(mode: ReviewMode): string {
  switch (mode) {
    case "flashcard":
      return "Memory card";
    case "sketch-to-english":
      return "Your sketch · type the meaning";
    case "sketch-to-target":
      return "Your sketch · type the word";
    case "type-target-to-english":
      return "Write the English meaning";
    case "type-english-to-target":
      return "Write the translated word";
    case "mc-target-to-english":
      return "What does it mean?";
    case "mc-english-to-target":
      return "Pick the word";
    case "audio-identify":
      return "Listen · choose the English meaning";
    case "cloze":
      return "Fill the blank";
    case "pronunciation-match":
      return "Match the pronunciation";
  }
}

function clozeParts(entry: VocabEntry): { before: string; after: string } | null {
  const text = entry.example.text;
  const bare = entry.lang === "fr" ? entry.headword.replace(/^(le |la |les |l'|un |une |des )/i, "") : entry.headword;
  const idx = text.toLowerCase().indexOf(bare.toLowerCase());
  if (idx === -1 || bare.length === 0) return null;
  return { before: text.slice(0, idx), after: text.slice(idx + bare.length) };
}

function clozeLabel(e: VocabEntry): string {
  return e.lang === "fr" ? e.headword.replace(/^(le |la |les |l'|un |une |des )/i, "") : e.headword;
}

function promptReading(entry: VocabEntry): string {
  if (entry.lang === "ja") return entry.romaji ?? entry.kana ?? "";
  if (entry.lang === "zh") return entry.pinyin ?? "";
  return entry.ipa ?? "";
}

function readingInline(entry: VocabEntry): string | null {
  if (entry.lang === "ja") return entry.kana !== entry.headword ? `${entry.kana} · ${entry.romaji}` : entry.romaji ?? null;
  if (entry.lang === "zh") return entry.pinyin ?? null;
  return entry.ipa ?? null;
}

/* ── empty & summary states ─────────────────────────────────── */

function collectedForLang(lang: Language): number {
  const { progress } = useLexi.getState();
  return Object.values(progress).filter((p) => p.lang === lang).length;
}

function PracticeSetup({
  lang,
  activeCount,
  dueCount,
  options,
  onToggle,
  onStart,
  canStart,
}: {
  lang: Language;
  activeCount: number;
  dueCount: number;
  options: Record<PracticeOption, boolean>;
  onToggle: (id: PracticeOption) => void;
  onStart: () => void;
  canStart: boolean;
}) {
  const meta = LANGUAGE_META[lang];
  return (
    <AppShell accentClass={meta.accentClass} tabs={false} scriptLang={lang}>
      <PageHeader title="Choose practice" subtitle={`${meta.name} · ${dueCount} due · ${activeCount} active`} backHref="/home" />

      <GlassCard bright className="p-5">
        <h1 className="display text-sm text-brand-a">WHAT SHOULD WE TEST?</h1>
        <p className="mt-2 text-sm text-ink-dim">Choose one or more. The session will mix only the formats you select.</p>

        <div className="mt-5 space-y-2.5">
          {PRACTICE_OPTIONS.map((option) => (
            <label
              key={option.id}
              className={clsx(
                "pressable flex cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] px-4 py-3",
                options[option.id] ? "card-accent" : "glass border-glass-border"
              )}
            >
              <input
                type="checkbox"
                checked={options[option.id]}
                onChange={() => onToggle(option.id)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--acc-a)]"
              />
              <span>
                <span className="block text-sm font-bold">{option.title}</span>
                <span className="mt-0.5 block text-xs opacity-70">{option.detail}</span>
              </span>
            </label>
          ))}
        </div>

        {activeCount === 0 && (
          <p className="mt-4 rounded-2xl tint px-4 py-3 text-sm text-ink-dim">
            No active words are available. Mastered and shelved words stay out of practice; learn or unshelve a word first.
          </p>
        )}

        <GlowButton full size="lg" className="mt-5" disabled={!canStart} onClick={onStart}>
          Start practice
        </GlowButton>
        <Link href={`/learn/${lang}`} className="mt-3 block">
          <GlowButton full variant="glass">Learn new words</GlowButton>
        </Link>
      </GlassCard>
    </AppShell>
  );
}

function EmptyReview({ lang, collected, onPractice }: { lang: Language; collected: number; onPractice: () => void }) {
  const meta = LANGUAGE_META[lang];
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-24 text-center">
      <p className="text-5xl">🌙</p>
      <h1 className="display mt-5 text-base">Nothing due right now</h1>
      <p className="mt-2 max-w-xs text-sm text-ink-dim">
        {collected > 0
          ? `Your ${meta.name} memories are holding strong — but the dojo never closes. Extra reps only make them stickier.`
          : `Nothing collected in ${meta.name} yet. Pick up a few words and practice opens right up.`}
      </p>
      <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
        {collected > 0 && (
          <GlowButton full size="lg" onClick={onPractice}>
            Practice anyway
          </GlowButton>
        )}
        <Link href={`/learn/${lang}`}>
          <GlowButton full variant={collected > 0 ? "glass" : "primary"} size={collected > 0 ? "md" : "lg"}>
            Learn new words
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

function Summary({
  correct,
  total,
  onAgain,
}: {
  lang: Language;
  correct: number;
  total: number;
  onAgain: () => void;
}) {
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  useEffect(() => {
    if (pct >= 80) sfx.fanfare();
  }, [pct]);
  return (
    <div className="flex flex-1 flex-col items-center justify-center py-24 text-center">
      <motion.p initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 15 }} className="text-6xl">
        {pct >= 80 ? "🔥" : pct >= 50 ? "💪" : "🌊"}
      </motion.p>
      <h1 className="display mt-6 text-lg">
        {correct}/{total} correct
      </h1>
      <p className="mt-2 max-w-xs text-sm text-ink-dim">
        {pct >= 80
          ? "Outstanding recall. The engine is pushing these words further out."
          : pct >= 50
            ? "Solid session — missed words will come back sooner."
            : "Tough one. Those words are rescheduled for quick reinforcement."}
      </p>
      <div className="mt-8 flex w-full max-w-xs flex-col gap-3">
        <GlowButton full size="lg" onClick={onAgain}>
          Keep practicing
        </GlowButton>
        <Link href="/games">
          <GlowButton full variant="glass">
            Play a game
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
