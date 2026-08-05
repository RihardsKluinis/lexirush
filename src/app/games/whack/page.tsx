"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot } from "@/components/Mascot";
import { FloatText, PixelBurst } from "@/components/Juice";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, playableCount, useLexi } from "@/lib/store";
import { GameQuestion, makeQuestions } from "@/lib/gameQuestions";
import { DEFAULT_SCRIPT, LANGUAGE_META } from "@/lib/types";
import { sample } from "@/lib/random";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Whack-a-Word — nine holes, cheeky Pips waving word signs.
 *
 * Pips pop up FAST and duck FAST. Bonk the one matching the prompt:
 * quicker bonks pay a speed bonus, streaks stack the multiplier and
 * 8+ sets the board ON FIRE for double points. Sleeping through a
 * wave just breaks your streak — only bonking the WRONG Pip costs a
 * heart (of three). The up-window keeps shrinking. Stay sharp.
 */

const HOLES = 9;
const HEARTS = 3;
const FIRE_AT = 8;

type Phase = "menu" | "run" | "over";

interface Spot {
  hole: number;
  label: string;
  correct: boolean;
  targetScript: boolean;
}

interface Wave {
  prompt: string;
  promptTarget: boolean;
  spots: Spot[];
}

export default function WhackAWord() {
  const ready = useRequireOnboarding();
  const router = useRouter();
  const progress = useLexi((s) => s.progress);
  const scores = useLexi((s) => s.scores);
  const recordScore = useLexi((s) => s.recordScore);
  const lang = useLexi((s) => s.profile.lastActiveLang);
  const scriptPref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;
  const reduceMotion = useReducedMotion();

  const meta = LANGUAGE_META[lang];
  const unlock = gamesUnlocked(progress, lang);
  const playable = playableCount(progress, lang);
  const best = bestScore(scores, "whack");

  const [phase, setPhase] = useState<Phase>("menu");
  const [waveNum, setWaveNum] = useState(0);
  const [wave, setWave] = useState<Wave | null>(null);
  const [bonk, setBonk] = useState<{ hole: number; good: boolean; gained?: number } | null>(null);
  const [reveal, setReveal] = useState(false);
  const [hearts, setHearts] = useState(HEARTS);
  const [points, setPoints] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [shake, setShake] = useState(false);

  const questionsRef = useRef<GameQuestion[]>([]);
  const resolving = useRef(false);
  const missTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const waveStart = useRef(0);
  const upForRef = useRef(2000);
  const streakRef = useRef(0);
  streakRef.current = streak;
  const heartsRef = useRef(HEARTS);
  heartsRef.current = hearts;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const onFire = streak >= FIRE_AT;
  const multiplier = Math.min(4, 1 + Math.floor(streak / 4)) * (onFire ? 2 : 1);

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  useEffect(
    () => () => {
      if (missTimer.current) clearTimeout(missTimer.current);
      if (nextTimer.current) clearTimeout(nextTimer.current);
    },
    []
  );

  const start = () => {
    const qs = makeQuestions(lang, 200, progress, Math.random, scriptPref);
    if (qs.length === 0) return; // not enough un-shelved words
    questionsRef.current = qs;
    setWaveNum(0);
    setHearts(HEARTS);
    setPoints(0);
    setStreak(0);
    setBestStreak(0);
    setBonk(null);
    setReveal(false);
    setShake(false);
    setPhase("run");
  };

  const resolve = (spot: Spot | null) => {
    if (resolving.current || phaseRef.current !== "run") return;
    resolving.current = true;
    if (missTimer.current) clearTimeout(missTimer.current);

    let nextHearts = heartsRef.current;
    let pause: number;
    if (spot?.correct) {
      const nextStreak = streakRef.current + 1;
      const fire = nextStreak >= FIRE_AT;
      const mult = Math.min(4, 1 + Math.floor(nextStreak / 4)) * (fire ? 2 : 1);
      const elapsed = performance.now() - waveStart.current;
      const speedBonus = Math.max(0, Math.round(10 * (1 - elapsed / upForRef.current)));
      const gained = (10 + speedBonus) * mult;
      sfx.pop();
      sfx.correct();
      if (fire && nextStreak === FIRE_AT) sfx.levelUp();
      setPoints((p) => p + gained);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setBonk({ hole: spot.hole, good: true, gained });
      pause = 380;
    } else if (spot) {
      // the ONLY way to lose a heart: bonking the wrong Pip
      sfx.wrong();
      nextHearts -= 1;
      setHearts(nextHearts);
      setStreak(0);
      setBonk({ hole: spot.hole, good: false });
      setReveal(true);
      setShake(true);
      setTimeout(() => setShake(false), 350);
      pause = 620;
    } else {
      // too slow — they duck and wave. no harm, streak gone.
      sfx.tick();
      setStreak(0);
      setReveal(true);
      pause = 320;
    }

    nextTimer.current = setTimeout(() => {
      if (nextHearts <= 0) {
        sfx.collapse();
        setPhase("over");
      } else {
        setWaveNum((n) => n + 1);
      }
    }, pause);
  };

  /* each wave: place the options on random holes, arm the duck timer */
  useEffect(() => {
    if (phase !== "run") return;
    const qs = questionsRef.current;
    const q = qs[waveNum % qs.length];
    const holes = sample(
      Array.from({ length: HOLES }, (_, i) => i),
      q.options.length
    );
    setWave({
      prompt: q.prompt,
      promptTarget: q.promptTarget,
      spots: q.options.map((o, i) => ({ hole: holes[i], ...o })),
    });
    setBonk(null);
    setReveal(false);
    resolving.current = false;
    // fast pop, fast duck — the window shrinks wave after wave
    const upFor = Math.max(750, (reduceMotion ? 3000 : 2000) - waveNum * 45);
    upForRef.current = upFor;
    waveStart.current = performance.now();
    missTimer.current = setTimeout(() => resolve(null), upFor);
    return () => {
      if (missTimer.current) clearTimeout(missTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, waveNum]);

  /* score recording */
  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "whack",
        lang,
        score: points,
        detail: `${waveNum} waves · streak ${bestStreak}`,
        at: Date.now(),
      });
    }
    if (phase !== "over") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (!ready || !unlock.unlocked) return null;

  return (
    <AppShell accentClass={meta.accentClass} tabs={phase !== "run"} scriptLang={lang}>
      {/* ── menu ── */}
      {phase === "menu" && (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <Mascot pose="idle" size={88} />
          <h1 className="display mt-5 text-2xl text-brand-a">WHACK-A-WORD</h1>
          <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
            Pips pop up fast and duck faster. <span className="text-brand-b">Bonk the right word</span> for combo gold —
            8 in a row sets the board <span className="hype-text display text-sm">ON FIRE ×2</span>. Only a{" "}
            <span className="text-bad">wrong bonk</span> costs a heart; snoozing just breaks your streak.
          </p>
          {best && (
            <p className="display mt-4 text-[11px] text-ink-faint">
              BEST <span className="text-brand-b">{best.score}</span> · {best.detail}
            </p>
          )}
          {playable < 2 ? (
            <NotEnoughWords playable={playable} langName={meta.name} />
          ) : (
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ GRAB THE HAMMER
              </GlowButton>
              <Link href="/games" className="display text-[10px] text-ink-faint hover:text-brand-a">
                ← BACK TO ARCADE
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── run ── */}
      {phase === "run" && wave && (
        <div className={clsx("flex min-h-[calc(100dvh-40px)] flex-col pb-4", shake && "screen-shake")}>
          {/* HUD */}
          <div className="display flex items-center justify-between text-[11px]">
            <button onClick={() => setPhase("menu")} aria-label="Quit run" className="glass pressable px-3 py-2 text-ink-faint">
              ✕
            </button>
            <div className={clsx("glass flex items-center gap-3 px-4 py-2", onFire && "fever-glow")}>
              <span key={points} className="score-bump text-brand-b">
                {points}
              </span>
              <span className={clsx(multiplier > 1 ? "text-brand-a" : "text-ink-faint")}>
                ×{multiplier}
                {onFire && "🔥"}
              </span>
            </div>
            <div className="glass px-3 py-2" aria-label={`${hearts} hearts left`}>
              {"❤".repeat(hearts)}
              <span className="opacity-25">{"❤".repeat(HEARTS - hearts)}</span>
            </div>
          </div>

          {/* prompt */}
          <GlassCard bright className={clsx("mt-3 px-4 py-2.5 text-center", onFire && "fever-glow")}>
            <p className="display text-[9px] uppercase text-ink-faint">
              {wave.promptTarget ? "Bonk the meaning!" : "Bonk the word!"}
            </p>
            <p className={clsx("mt-0.5 text-2xl font-bold leading-tight", wave.promptTarget && meta.fontClass)}>
              {wave.prompt}
            </p>
          </GlassCard>

          {/* the nine holes */}
          <div
            className={clsx("relative mt-3 grid flex-1 grid-cols-3 gap-2 p-3", onFire && "fever-glow")}
            style={{ border: "3px solid var(--outline)", background: "var(--void-2)" }}
          >
            {onFire && <div className="hype-pulse pointer-events-none absolute inset-0" aria-hidden />}
            {Array.from({ length: HOLES }, (_, hole) => {
              const spot = wave.spots.find((s) => s.hole === hole);
              const bonked = bonk?.hole === hole;
              return (
                <button
                  key={`${waveNum}-${hole}`}
                  disabled={!spot}
                  onClick={() => spot && resolve(spot)}
                  aria-label={spot ? `Bonk ${spot.label}` : "Empty hole"}
                  className="relative flex min-h-24 items-end justify-center overflow-visible"
                  style={{ background: "var(--void-3)", border: "3px solid var(--outline)" }}
                >
                  {/* hole shadow */}
                  <div className="absolute inset-x-2 bottom-1 h-2.5" style={{ background: "var(--outline)" }} />
                  {spot && (
                    <div className={clsx("relative flex flex-col items-center pb-2", !reduceMotion && "px-rise")}>
                      <span
                        className={clsx(
                          "display mb-1 max-w-full px-1.5 py-1 text-[11px] leading-tight",
                          spot.targetScript && meta.fontClass,
                          reveal && spot.correct && "pop-text"
                        )}
                        style={{
                          background: bonked ? (bonk!.good ? "var(--good)" : "var(--bad)") : "var(--glass)",
                          border: "2px solid var(--outline)",
                          color: bonked ? "var(--ink-on-block)" : undefined,
                        }}
                      >
                        {spot.label}
                      </span>
                      <Mascot size={34} bounce={false} pose={bonked ? (bonk!.good ? "happy" : "sad") : "idle"} />
                      {bonked && bonk!.good && (
                        <>
                          <PixelBurst className="left-1/2 top-1/2" />
                          <FloatText className="-top-4 left-1/2 -translate-x-1/2 text-base">+{bonk!.gained}</FloatText>
                        </>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          <p className={clsx("display mt-2 text-center text-[9px]", onFire ? "hype-text" : "text-ink-faint")}>
            {onFire ? `🔥 ON FIRE ×2 — STREAK ${streak} 🔥` : `WAVE ${waveNum + 1} · STREAK ${streak} 🔗 · ${FIRE_AT} = ON FIRE`}
          </p>
        </div>
      )}

      {/* ── over ── */}
      {phase === "over" && (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <Mascot pose="sad" size={80} />
          <h1 className="display mt-5 text-xl text-brand-a">THE PIPS WIN!</h1>
          <p className="mt-3 text-lg text-ink-dim">
            <span className="display text-brand-b">{points} PTS</span> · {waveNum} waves survived
          </p>
          <p className="display mt-2 text-[11px] text-ink-faint">BEST STREAK {bestStreak} 🔗</p>
          {best && points > best.score && <p className="pop-text display mt-2 text-[11px]">NEW BEST!</p>}
          <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
            <GlowButton size="lg" full onClick={start}>
              ▶ REMATCH
            </GlowButton>
            <Link href="/games">
              <GlowButton variant="glass" full>
                ARCADE
              </GlowButton>
            </Link>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function NotEnoughWords({ playable, langName }: { playable: number; langName: string }) {
  return (
    <div className="mt-8 w-full max-w-xs">
      <GlassCard block="pink" className="p-4 text-center">
        <p className="display text-[10px] leading-relaxed">NOT ENOUGH WORDS</p>
        <p className="mt-2 text-sm text-ink-dim">
          Only {playable} of your {langName} words are active — the rest are shelved. Un-shelve some, or collect more.
        </p>
      </GlassCard>
      <Link href="/collection" className="mt-3 block">
        <GlowButton variant="glass" full>
          OPEN SHELF
        </GlowButton>
      </Link>
      <Link href="/games" className="mt-3 block display text-center text-[10px] text-ink-faint hover:text-brand-a">
        ← BACK TO ARCADE
      </Link>
    </div>
  );
}
