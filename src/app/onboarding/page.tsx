"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Language, LANGUAGE_META, LANGUAGES } from "@/lib/types";
import { useLexi } from "@/lib/store";
import { clsx } from "@/lib/clsx";
import { sfx } from "@/lib/audio";
import { useRequireAuth } from "@/lib/hooks";

const GOALS = [
  { words: 3, label: "Browsing", blurb: "a few pieces now and then" },
  { words: 5, label: "Collecting", blurb: "steady visits, steady shelf" },
  { words: 10, label: "Hoarding", blurb: "clear the catalog fast" },
];

export default function Onboarding() {
  const router = useRouter();
  const authenticated = useRequireAuth();
  const completeOnboarding = useLexi((s) => s.completeOnboarding);
  const [step, setStep] = useState(0);
  const [lang, setLang] = useState<Language | null>(null);
  const [goal, setGoal] = useState<number | null>(null);
  const [name, setName] = useState("");

  const canNext = step === 0 ? lang !== null : step === 1 ? goal !== null : true;
  const accentClass = lang ? LANGUAGE_META[lang].accentClass : "";

  const next = () => {
    if (!canNext) return;
    sfx.pop();
    if (step === 2) {
      completeOnboarding(name.trim() || "Learner", lang!, goal!);
      router.push("/home");
      return;
    }
    setStep((s) => s + 1);
  };

  if (!authenticated) return null;

  return (
    <div className={clsx("relative flex-1", accentClass)}>
      <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-6 pt-[calc(24px+env(safe-area-inset-top))] pb-[calc(28px+env(safe-area-inset-bottom))]">
        {/* progress dots */}
        <div className="flex items-center justify-between">
          <span className="display text-xs text-brand-a">LEXIRUSH</span>
          <div className="flex gap-1.5" aria-label={`Step ${step + 1} of 3`}>
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={clsx(
                  "h-2 rounded-full border border-glass-border transition-all duration-300",
                  i === step ? "w-7 bg-brand-a" : i < step ? "w-3.5 bg-[var(--block-pink)]" : "w-3.5 bg-glass"
                )}
              />
            ))}
          </div>
        </div>

        <div className="flex flex-1 flex-col justify-center py-8">
          <AnimatePresence mode="wait">
            {step === 0 && (
              <Step key="lang" over="Select one" title={<>Which language are you collecting?</>}>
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
              </Step>
            )}

            {step === 1 && (
              <Step key="goal" over="Your pace" title={<>How do you like to shop?</>}>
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
              </Step>
            )}

            {step === 2 && (
              <Step key="name" over="Almost there" title={<>What should we call you?</>}>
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
                    Your profile and learning progress will be saved to your signed-in account.
                  </p>
                </motion.div>
              </Step>
            )}
          </AnimatePresence>
        </div>

        {/* bottom controls */}
        <div className="flex items-center gap-3">
          <button
            aria-label="Back"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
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
            {step === 2 ? "Start collecting" : "Next"}
            <Arrow />
          </button>
        </div>
      </main>
    </div>
  );
}

function Step({ over, title, children }: { over: string; title: React.ReactNode; children: React.ReactNode }) {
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
