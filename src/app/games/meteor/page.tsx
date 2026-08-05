"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot, PixelSparkle } from "@/components/Mascot";
import { PixelBurst } from "@/components/Juice";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, playableCount, useLexi } from "@/lib/store";
import { GameQuestion, makeQuestions } from "@/lib/gameQuestions";
import { DEFAULT_SCRIPT, LANGUAGE_META } from "@/lib/types";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Meteor Guard — tower-defense dread, one word at a time.
 *
 * A word-meteor falls toward Pip City; tap its translation to zap it
 * mid-air. The higher you catch it, the fatter the height bonus.
 * Wrong taps and crash landings each cost one of three shields, and
 * every zap makes the next meteor fall faster. Hold the line.
 */

const SHIELDS = 3;
const START_FALL_MS = 6000;
const MIN_FALL_MS = 2600;
const RAMP_PER_ZAP = 130;
const RESOLVE_PAUSE = 520;

type Phase = "menu" | "run" | "over";

export default function MeteorGuardPage() {
  return (
    <Suspense fallback={null}>
      <MeteorGuard />
    </Suspense>
  );
}

function MeteorGuard() {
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
  const best = bestScore(scores, "meteor");

  const [phase, setPhase] = useState<Phase>("menu");
  const [questions, setQuestions] = useState<GameQuestion[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [points, setPoints] = useState(0);
  const [shields, setShields] = useState(SHIELDS);
  const [streak, setStreak] = useState(0);
  const [zapped, setZapped] = useState(0);
  const [wrongPicked, setWrongPicked] = useState<number[]>([]);
  const [boom, setBoom] = useState<null | { xPct: number; yPx: number; text: string; good: boolean }>(null);
  const [shake, setShake] = useState(false);
  const challenge = useLevelChallenge("meteor");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);

  const fieldRef = useRef<HTMLDivElement>(null);
  const meteorRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const progRef = useRef(0);
  const xPctRef = useRef(50);
  const resolving = useRef(false);
  const nextTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const zappedRef = useRef(0);
  zappedRef.current = zapped;
  const streakRef = useRef(0);
  streakRef.current = streak;
  const shieldsRef = useRef(SHIELDS);
  shieldsRef.current = shields;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const multiplier = Math.min(5, 1 + Math.floor(streak / 4));

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      if (nextTimer.current) clearTimeout(nextTimer.current);
    },
    []
  );

  const start = () => {
    const qs = makeQuestions(lang, 200, progress, Math.random, scriptPref);
    if (qs.length === 0) return; // not enough un-shelved words
    setQuestions(qs);
    setQIndex(0);
    setPoints(0);
    setShields(SHIELDS);
    setStreak(0);
    setZapped(0);
    setWrongPicked([]);
    setBoom(null);
    setChResult(null);
    setPhase("run");
  };

  /* map challenge: hitting the 3★ score ends the run in triumph */
  useEffect(() => {
    if (phase === "run" && challenge.active && challenge.shouldEnd(points)) {
      sfx.fanfare();
      setPhase("over");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, phase, challenge.active]);

  const advance = (nextShields: number) => {
    nextTimer.current = setTimeout(() => {
      setBoom(null);
      setWrongPicked([]);
      if (nextShields <= 0) {
        sfx.collapse();
        setPhase("over");
      } else {
        setQIndex((i) => i + 1);
      }
    }, RESOLVE_PAUSE);
  };

  const land = () => {
    if (resolving.current) return;
    resolving.current = true;
    sfx.collapse();
    const nextShields = shieldsRef.current - 1;
    setShields(nextShields);
    setStreak(0);
    setShake(true);
    setTimeout(() => setShake(false), 350);
    const H = fieldRef.current?.clientHeight ?? 300;
    setBoom({ xPct: reduceMotion ? 50 : xPctRef.current, yPx: H - 96, text: "💥 −1 🛡", good: false });
    advance(nextShields);
  };

  /* one meteor per question: rAF drives the fall (or the drain bar) */
  useEffect(() => {
    if (phase !== "run") return;
    progRef.current = 0;
    xPctRef.current = 14 + Math.random() * 72;
    resolving.current = false;
    const duration = Math.max(MIN_FALL_MS, START_FALL_MS - zappedRef.current * RAMP_PER_ZAP);
    let last = performance.now();
    const step = (now: number) => {
      if (phaseRef.current !== "run") return;
      const dt = Math.min(40, now - last);
      last = now;
      if (!resolving.current) {
        progRef.current += dt / duration;
        if (progRef.current >= 1) {
          progRef.current = 1;
          land();
          return;
        }
      }
      const field = fieldRef.current;
      const el = meteorRef.current;
      if (field && el) {
        const H = field.clientHeight;
        if (reduceMotion) {
          el.style.left = "50%";
          el.style.transform = "translate(-50%, 24px)";
          if (barRef.current) barRef.current.style.width = `${(1 - progRef.current) * 100}%`;
        } else {
          el.style.left = `${xPctRef.current}%`;
          el.style.transform = `translate(-50%, ${progRef.current * (H - 110)}px)`;
        }
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, qIndex, reduceMotion]);

  const answer = useCallback((correct: boolean, optIdx: number) => {
    if (resolving.current || phaseRef.current !== "run") return;
    if (correct) {
      resolving.current = true;
      const heightBonus = Math.round((1 - progRef.current) * 20);
      const mult = Math.min(5, 1 + Math.floor((streakRef.current + 1) / 4));
      const gained = (10 + heightBonus) * mult;
      sfx.pop();
      sfx.correct();
      if (heightBonus >= 15) sfx.levelUp();
      setPoints((p) => p + gained);
      setStreak((s) => s + 1);
      setZapped((z) => z + 1);
      const H = fieldRef.current?.clientHeight ?? 300;
      setBoom({
        xPct: reduceMotion ? 50 : xPctRef.current,
        yPx: reduceMotion ? 40 : progRef.current * (H - 110) + 20,
        text: heightBonus >= 15 ? `☄️ SKY SHOT! +${gained}` : `+${gained}`,
        good: true,
      });
      advance(shieldsRef.current);
    } else {
      sfx.wrong();
      setWrongPicked((w) => [...w, optIdx]);
      setStreak(0);
      const nextShields = shieldsRef.current - 1;
      setShields(nextShields);
      if (nextShields <= 0) {
        resolving.current = true;
        advance(0);
      }
    }
  }, [reduceMotion]);

  /* score recording */
  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "meteor",
        lang,
        score: points,
        detail: `${zapped} meteors zapped`,
        at: Date.now(),
      });
      if (challenge.active) setChResult(challenge.finish(points));
    }
    if (phase !== "over") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (!ready || !unlock.unlocked) return null;

  const q = questions.length > 0 ? questions[qIndex % questions.length] : null;

  return (
    <AppShell accentClass={meta.accentClass} tabs={phase !== "run"} scriptLang={lang}>
      {/* ── menu ── */}
      {phase === "menu" && (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <Mascot pose="idle" size={88} />
          <h1 className="display mt-5 text-2xl text-brand-a">METEOR GUARD</h1>
          <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
            Word-meteors rain on Pip City. Tap the <span className="text-brand-b">right translation</span> to zap them —
            the higher the zap, the fatter the bonus. Crashes and wrong taps cost shields. You have three.
          </p>
          {best && (
            <p className="display mt-4 text-[11px] text-ink-faint">
              BEST <span className="text-brand-b">{best.score}</span> · {best.detail}
            </p>
          )}
          {challenge.active && challenge.spec && (
            <div className="mt-5 w-full max-w-xs">
              <ChallengeBanner spec={challenge.spec} />
            </div>
          )}
          {playable < 2 ? (
            <NotEnoughWords playable={playable} langName={meta.name} />
          ) : (
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ RAISE THE SHIELDS
              </GlowButton>
              <Link href="/games" className="display text-[10px] text-ink-faint hover:text-brand-a">
                ← BACK TO ARCADE
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── run ── */}
      {phase === "run" && q && (
        <div className={clsx("flex min-h-[calc(100dvh-40px)] flex-col pb-4", shake && "screen-shake")}>
          {/* HUD */}
          <div className="display flex items-center justify-between text-[11px]">
            <button onClick={() => setPhase("menu")} aria-label="Quit run" className="glass pressable px-3 py-2 text-ink-faint">
              ✕
            </button>
            <div className="glass flex items-center gap-3 px-4 py-2">
              <span key={points} className="score-bump text-brand-b">
                {points}
              </span>
              <span className={clsx(multiplier > 1 ? "text-brand-a" : "text-ink-faint")}>×{multiplier}</span>
            </div>
            <div className="glass px-3 py-2" aria-label={`${shields} shields left`}>
              {"🛡".repeat(shields)}
              <span className="opacity-25">{"🛡".repeat(Math.max(0, SHIELDS - shields))}</span>
            </div>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={points} />}

          {/* sky */}
          <div
            ref={fieldRef}
            className="relative mt-3 flex-1 overflow-hidden"
            style={{
              border: "3px solid var(--outline)",
              background: "linear-gradient(to bottom, var(--void) 0%, var(--void-2) 55%, var(--void-3) 100%)",
              minHeight: 300,
            }}
            aria-label="Meteor falling toward Pip City"
          >
            {/* reduced-motion countdown bar */}
            {reduceMotion && (
              <div className="tint absolute inset-x-3 top-2 h-3" style={{ border: "2px solid var(--outline)" }}>
                <div ref={barRef} className="h-full" style={{ width: "100%", background: "var(--warn)" }} />
              </div>
            )}

            {/* the meteor */}
            <div
              key={qIndex}
              ref={meteorRef}
              className="absolute top-0 z-10"
              style={{ left: "50%", transform: "translate(-50%, -60px)" }}
            >
              <div className="flex flex-col items-center">
                <span className="text-2xl" aria-hidden>
                  ☄️
                </span>
                <span
                  className={clsx("display px-2 py-1 text-sm leading-tight", q.promptTarget && meta.fontClass)}
                  style={{
                    background: "var(--glass)",
                    border: "3px solid var(--block-coral)",
                    boxShadow: "0 3px 0 0 var(--outline)",
                    whiteSpace: "nowrap",
                  }}
                >
                  {q.prompt}
                </span>
              </div>
            </div>

            {/* boom pop */}
            {boom && (
              <div
                className="pointer-events-none absolute z-20 -translate-x-1/2"
                style={{ left: `${boom.xPct}%`, top: boom.yPx }}
              >
                {boom.good && <PixelBurst className="left-1/2 top-1/2" />}
                <span className={clsx("px-float pop-text display text-base", !boom.good && "!text-bad")}>
                  {boom.text}
                  {boom.good && <PixelSparkle className="ml-1 inline-block" />}
                </span>
              </div>
            )}

            {/* Pip City skyline */}
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-around" aria-hidden>
              {[34, 52, 40, 64, 44, 56, 36].map((h, i) => (
                <div
                  key={i}
                  className="w-8"
                  style={{
                    height: h,
                    background: i % 2 === 0 ? "var(--void-3)" : "var(--glass-strong)",
                    border: "3px solid var(--outline)",
                    borderBottom: "none",
                  }}
                />
              ))}
              <div className="absolute bottom-1 left-1/2 -translate-x-1/2">
                <Mascot size={30} bounce={false} pose={shields < SHIELDS ? "sad" : "idle"} />
              </div>
            </div>
          </div>

          {/* the zap buttons */}
          <p className="display mt-2 text-center text-[9px] uppercase text-ink-faint">
            {q.promptTarget ? "Zap with the meaning!" : "Zap with the word!"}
          </p>
          <div className="mt-1 grid grid-cols-1 gap-2">
            {q.options.map((o, i) => (
              <button
                key={`${qIndex}-${i}`}
                onClick={() => answer(o.correct, i)}
                disabled={wrongPicked.includes(i)}
                className={clsx(
                  "pressable glass px-4 py-2.5 text-center text-lg leading-tight hover:bg-glass-strong",
                  "disabled:opacity-30 disabled:pointer-events-none",
                  o.targetScript && meta.fontClass
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── over ── */}
      {phase === "over" &&
        (challenge.active && challenge.spec && chResult ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 py-10 text-center">
            <Mascot pose={chResult.stars > 0 ? "cheer" : "sad"} size={80} />
            <ChallengeResult
              spec={challenge.spec}
              lang={challenge.lang}
              score={points}
              result={chResult}
              isFirstWin={challenge.isFirstWin}
              onRetry={start}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <Mascot pose="sad" size={80} />
            <h1 className="display mt-5 text-xl text-brand-a">THE CITY FELL!</h1>
            <p className="mt-3 text-lg text-ink-dim">
              <span className="display text-brand-b">{points} PTS</span> · {zapped} meteors zapped
            </p>
            {best && points > best.score && <p className="pop-text display mt-2 text-[11px]">NEW BEST!</p>}
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ REBUILD & DEFEND
              </GlowButton>
              <Link href="/games">
                <GlowButton variant="glass" full>
                  ARCADE
                </GlowButton>
              </Link>
            </div>
          </div>
        ))}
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
