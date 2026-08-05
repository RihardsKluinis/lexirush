"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { DEFAULT_SCRIPT, Language, LANGUAGE_META, LANGUAGES, displayReading, displayWord } from "@/lib/types";
import { useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import { challengeHref, LEVELS_PER_WORD } from "@/lib/levels";
import { gameMeta } from "@/lib/arcade";
import { levelGame } from "@/lib/levels";
import { IntroCinematic } from "@/components/IntroCinematic";
import { AudioButton } from "@/components/AudioButton";
import { logEvent } from "@/lib/analytics";
import { clsx } from "@/lib/clsx";
import { sfx } from "@/lib/audio";
import { useAccountState, useRequireAuth } from "@/lib/hooks";

const GOALS = [
  { words: 3, label: "Browsing", blurb: "a few pieces now and then" },
  { words: 5, label: "Collecting", blurb: "steady visits, steady shelf" },
  { words: 10, label: "Hoarding", blurb: "clear the catalog fast" },
];

/** the swipeable "already know it?" pool: first N common words */
const KNOW_POOL = 12;
/** words collected fresh during onboarding */
const FIRST_WORDS = 3;

type Step = "lang" | "pace" | "know" | "learn" | "name";
const STEPS: Step[] = ["lang", "pace", "know", "learn", "name"];

export default function Onboarding() {
  const router = useRouter();
  const authenticated = useRequireAuth();
  const account = useAccountState();
  const hydrated = useLexi((s) => s.hydrated);
  const introSeen = useLexi((s) => s.profile.introSeen);
  const progress = useLexi((s) => s.progress);
  const completeOnboarding = useLexi((s) => s.completeOnboarding);
  const updateProfile = useLexi((s) => s.updateProfile);
  const knowWord = useLexi((s) => s.knowWord);
  const learnWord = useLexi((s) => s.learnWord);

  const [step, setStep] = useState<Step>("lang");
  const [lang, setLang] = useState<Language | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  const [known, setKnown] = useState<Set<string>>(new Set());
  const [learned, setLearned] = useState(false);
  const [name, setName] = useState("");

  const stepIndex = STEPS.indexOf(step);
  const accentClass = lang ? LANGUAGE_META[lang].accentClass : "";
  const showIntro = hydrated && !introSeen;

  const knowCandidates = useMemo(
    () => (lang ? entriesForLang(lang).slice(0, KNOW_POOL) : []),
    [lang]
  );
  const learnCandidates = useMemo(
    () =>
      lang
        ? entriesForLang(lang)
            .filter((e) => !known.has(e.id) && !progress[e.id])
            .slice(0, FIRST_WORDS)
        : [],
    [lang, known, progress]
  );

  const canNext =
    step === "lang" ? lang !== null : step === "pace" ? goal !== null : step === "learn" ? learned : true;

  const firstLevelGame = lang ? gameMeta(levelGame(lang, 0)) : null;

  const next = () => {
    if (!canNext) return;
    sfx.pop();
    logEvent("onboard_step", { data: { step } });

    if (step === "know") {
      // bank the already-known words: straight to the shelf, no reviews
      for (const e of knowCandidates) if (known.has(e.id)) knowWord(e);
    }

    if (step === "name") {
      completeOnboarding(name.trim() || "Learner", lang!, goal!);
      logEvent("onboard_done", { lang: lang! });
      // the instant first win: level 1 of the word road, right now
      router.push(`${challengeHref(lang!, 0)}&first=1`);
      return;
    }
    setStep(STEPS[stepIndex + 1]);
  };

  const collectFirstWords = () => {
    for (const e of learnCandidates) learnWord(e);
    for (const e of learnCandidates) logEvent("learn_word", { lang: e.lang, data: { word: e.id } });
    setLearned(true);
    sfx.levelUp();
  };

  if (!authenticated) return null;

  if (showIntro) {
    return (
      <IntroCinematic
        onDone={() => {
          updateProfile({ introSeen: true });
        }}
      />
    );
  }

  return (
    <div className={clsx("relative flex-1", accentClass)}>
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-6 pt-[calc(24px+env(safe-area-inset-top))] pb-[calc(28px+env(safe-area-inset-bottom))]">
        {/* progress dots */}
        <div className="flex items-center justify-between">
          <span className="display text-xs text-brand-a">LEXIRUSH</span>
          <div className="flex gap-1.5" aria-label={`Step ${stepIndex + 1} of ${STEPS.length}`}>
            {STEPS.map((s, i) => (
              <span
                key={s}
                className={clsx(
                  "h-2 rounded-full border border-glass-border transition-all duration-300",
                  i === stepIndex ? "w-7 bg-brand-a" : i < stepIndex ? "w-3.5 bg-[var(--block-pink)]" : "w-3.5 bg-glass"
                )}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-center py-8">
          <AnimatePresence mode="wait">
            {step === "lang" && (
              <StepShell key="lang" over="Select one" title={<>Which language are you collecting?</>}>
                <div className="mt-8 flex flex-col gap-3">
                  {LANGUAGES.map((code, i) => {
                    const meta = LANGUAGE_META[code];
                    const selected = lang === code;
                    return (
                      <motion.button
                        key={code}
                        initial={{ opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.08 + i * 0.07, duration: 0.4 }}
                        onClick={() => {
                          setLang(code);
                          setKnown(new Set());
                          setLearned(false);
                          sfx.tick();
                        }}
                        aria-pressed={selected}
                        className={clsx(
                          meta.accentClass,
                          "pressable flex items-center gap-4 rounded-[24px] border-[1.5px] border-glass-border p-5 text-left",
                          selected ? "glass-bright edge-glow" : "bg-glass hover:bg-void-3"
                        )}
                      >
                        <span
                          className={clsx(
                            "display flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-glass-border text-lg font-bold",
                            selected ? "bg-glass" : "tint",
                            meta.fontClass
                          )}
                          aria-hidden
                        >
                          {meta.nativeName.slice(0, 2)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xl font-bold leading-tight">
                            {meta.name}
                            <span className={clsx("ml-2 text-lg text-ink-faint", meta.fontClass)}>
                              {meta.nativeName}
                            </span>
                          </span>
                          <span className="block text-sm mt-0.5 text-ink-dim">{meta.tagline}</span>
                        </span>
                        <span
                          className={clsx(
                            "flex h-6 w-6 items-center justify-center rounded-full border-[1.5px] text-[11px] font-black",
                            selected ? "border-glass-border bg-brand-a text-void" : "border-[var(--glass-border-soft)] text-transparent"
                          )}
                          aria-hidden
                        >
                          ✓
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </StepShell>
            )}

            {step === "pace" && (
              <StepShell key="pace" over="Your pace" title={<>How do you like to shop?</>}>
                <div className="mt-8 flex flex-col gap-3">
                  {GOALS.map((g, i) => {
                    const selected = goal === g.words;
                    return (
                      <motion.button
                        key={g.words}
                        initial={{ opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.08 + i * 0.07, duration: 0.4 }}
                        onClick={() => {
                          setGoal(g.words);
                          sfx.tick();
                        }}
                        aria-pressed={selected}
                        className={clsx(
                          "pressable flex items-center gap-4 rounded-[24px] border-[1.5px] border-glass-border p-5 text-left",
                          selected ? "glass-bright edge-glow" : "bg-glass hover:bg-void-3"
                        )}
                      >
                        <span
                          className={clsx(
                            "display flex h-12 w-12 items-center justify-center rounded-2xl border-[1.5px] border-glass-border text-lg font-bold",
                            selected ? "bg-glass" : "tint"
                          )}
                        >
                          {g.words}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xl font-bold leading-tight">{g.label}</span>
                          <span className="block text-sm mt-0.5 text-ink-dim">
                            ~{g.words} new words a visit · {g.blurb}
                          </span>
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
              </StepShell>
            )}

            {step === "know" && lang && (
              <StepShell
                key="know"
                over="Head start"
                title={<>Tap anything you already know</>}
              >
                <p className="mt-3 text-sm text-ink-dim">
                  Known words go straight to your shelf and push you further along the road. Know none? Just continue.
                </p>
                <div className="mt-6 grid grid-cols-2 gap-2.5">
                  {knowCandidates.map((e, i) => {
                    const meta = LANGUAGE_META[lang];
                    const selected = known.has(e.id);
                    return (
                      <motion.button
                        key={e.id}
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ delay: 0.04 * i, duration: 0.3 }}
                        onClick={() => {
                          const nextSet = new Set(known);
                          if (selected) nextSet.delete(e.id);
                          else nextSet.add(e.id);
                          setKnown(nextSet);
                          sfx.tick();
                        }}
                        aria-pressed={selected}
                        className={clsx(
                          "pressable rounded-2xl border-[1.5px] border-glass-border p-3 text-left",
                          selected ? "glass-bright edge-glow" : "bg-glass hover:bg-void-3"
                        )}
                      >
                        <span className={clsx("block text-lg font-bold leading-tight", meta.fontClass)}>
                          {displayWord(e, DEFAULT_SCRIPT)}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-ink-dim">
                          {e.meaning}
                          {selected ? " · ✓ known" : ""}
                        </span>
                      </motion.button>
                    );
                  })}
                </div>
                <p className="display mt-4 text-[9px] text-ink-faint">
                  {known.size > 0
                    ? `${known.size} TO THE SHELF — THAT'S ${known.size * LEVELS_PER_WORD} EXTRA LEVELS OF ROAD`
                    : "ALL NEW? PERFECT — EVERYONE STARTS SOMEWHERE"}
                </p>
              </StepShell>
            )}

            {step === "learn" && lang && (
              <StepShell key="learn" over="Your first pieces" title={<>Three words to open the road</>}>
                <div className="mt-6 flex flex-col gap-3">
                  {learnCandidates.map((e, i) => {
                    const meta = LANGUAGE_META[lang];
                    const reading = displayReading(e, DEFAULT_SCRIPT);
                    return (
                      <motion.div
                        key={e.id}
                        initial={{ opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.1 + i * 0.12, duration: 0.4 }}
                        className={clsx(
                          "rounded-[24px] border-[1.5px] border-glass-border p-4",
                          learned ? "glass-bright" : "bg-glass"
                        )}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className={clsx("text-2xl font-bold leading-tight", meta.fontClass)}>
                              {displayWord(e, DEFAULT_SCRIPT)}
                            </p>
                            {reading && <p className="mt-0.5 text-xs text-ink-faint">{reading}</p>}
                            <p className="mt-1 text-sm font-semibold text-ink-dim">{e.meaning}</p>
                          </div>
                          <AudioButton text={e.headword} lang={e.lang} size="md" slowToggle={false} />
                        </div>
                        <p className={clsx("mt-2 text-sm text-ink-faint", meta.fontClass)}>{e.example.text}</p>
                        <p className="text-xs text-ink-faint">{e.example.translation}</p>
                      </motion.div>
                    );
                  })}
                </div>
                {!learned ? (
                  <button
                    onClick={collectFirstWords}
                    className="pressable card-accent display mt-5 w-full rounded-full border-[1.5px] border-glass-border py-4 text-[11px]"
                  >
                    ✨ COLLECT ALL {learnCandidates.length} — OPEN THE ROAD
                  </button>
                ) : (
                  <p className="pop-text display mt-5 text-center text-[10px]">
                    ON THE SHELF! {LEVELS_PER_WORD * FIRST_WORDS} LEVELS OF ROAD JUST OPENED
                  </p>
                )}
              </StepShell>
            )}

            {step === "name" && (
              <StepShell key="name" over="Almost there" title={<>What should we call you?</>}>
                <motion.div
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1, duration: 0.4 }}
                  className="mt-8"
                >
                  <input
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && next()}
                    placeholder="Your name (optional)"
                    maxLength={24}
                    className="w-full rounded-[24px] border-[1.5px] border-glass-border bg-glass px-6 py-5 text-lg font-semibold text-ink placeholder:text-ink-faint outline-none focus:edge-glow"
                  />
                  <p className="mt-3 px-2 text-xs text-ink-faint">
                    {account.isAnonymous
                      ? "You're browsing as a guest — everything is saved on this device and can be attached to a free account any time from Profile."
                      : "Your profile and learning progress will be saved to your signed-in account."}
                  </p>
                  {firstLevelGame && (
                    <p className="display mt-5 px-2 text-[10px] text-brand-b">
                      NEXT: LEVEL 1 — {firstLevelGame.emoji} {firstLevelGame.title.toUpperCase()}
                    </p>
                  )}
                </motion.div>
              </StepShell>
            )}
          </AnimatePresence>
        </div>

        {/* bottom controls */}
        <div className="flex items-center gap-3">
          <button
            aria-label="Back"
            disabled={stepIndex === 0}
            onClick={() => setStep(STEPS[Math.max(0, stepIndex - 1)])}
            className="pressable flex h-14 w-14 items-center justify-center rounded-full border-[1.5px] border-glass-border bg-glass text-brand-a disabled:opacity-30"
          >
            <Arrow left />
          </button>
          <button
            onClick={next}
            disabled={!canNext}
            className={clsx(
              "pressable flex h-14 flex-1 items-center justify-center gap-3 rounded-full border-[1.5px] text-base font-bold",
              canNext
                ? "card-accent border-glass-border edge-glow"
                : "border-[var(--glass-border-soft)] bg-glass text-ink-faint"
            )}
          >
            {step === "name" ? "Play your first level" : step === "know" && known.size === 0 ? "All new to me" : "Next"}
            <Arrow />
          </button>
        </div>
      </main>
    </div>
  );
}

function StepShell({ over, title, children }: { over: string; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
    >
      <p className="display text-[9px] uppercase text-ink-faint">{over}</p>
      <h1 className="display mt-3 text-lg leading-relaxed text-brand-a">{title}</h1>
      {children}
    </motion.section>
  );
}

function Arrow({ left }: { left?: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={left ? { transform: "scaleX(-1)" } : undefined}
    >
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  );
}
