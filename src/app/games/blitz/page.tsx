"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot, PixelSparkle } from "@/components/Mascot";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, playableCount, useLexi } from "@/lib/store";
import { GameQuestion, makeQuestions } from "@/lib/gameQuestions";
import { DEFAULT_SCRIPT, LANGUAGE_META } from "@/lib/types";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Word Blitz — 60 seconds, all gas, no brakes.
 *
 * One question at a time, chain correct answers to climb the combo
 * multiplier. Ten in a row ignites FEVER MODE: double points and a
 * pulsing rim until you slip. A wrong answer burns 3 seconds and
 * resets the chain — accuracy IS speed.
 */

const RUN_SECONDS = 60;
const FEVER_AT = 10;
const WRONG_PENALTY = 3;

type Phase = "menu" | "run" | "over";

export default function WordBlitzPage() {
  return (
    <Suspense fallback={null}>
      <WordBlitz />
    </Suspense>
  );
}

function WordBlitz() {
  const ready = useRequireOnboarding();
  const router = useRouter();
  const progress = useLexi((s) => s.progress);
  const scores = useLexi((s) => s.scores);
  const recordScore = useLexi((s) => s.recordScore);
  const lang = useLexi((s) => s.profile.lastActiveLang);
  const scriptPref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;

  const meta = LANGUAGE_META[lang];
  const unlock = gamesUnlocked(progress, lang);
  const playable = playableCount(progress, lang);
  const best = bestScore(scores, "blitz");

  const [phase, setPhase] = useState<Phase>("menu");
  const [questions, setQuestions] = useState<GameQuestion[]>([]);
  const [qIndex, setQIndex] = useState(0);
  const [points, setPoints] = useState(0);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [timeLeft, setTimeLeft] = useState(RUN_SECONDS);
  const [shake, setShake] = useState(false);
  const [pop, setPop] = useState<string | null>(null);
  const challenge = useLevelChallenge("blitz");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);

  const timeRef = useRef(RUN_SECONDS);
  const lastTickSec = useRef(RUN_SECONDS);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const fever = combo >= FEVER_AT;
  const multiplier = Math.min(5, 1 + Math.floor(combo / 5));

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  const start = () => {
    const qs = makeQuestions(lang, 240, progress, Math.random, scriptPref);
    if (qs.length === 0) return; // not enough un-shelved words
    setQuestions(qs);
    setQIndex(0);
    setPoints(0);
    setCombo(0);
    setBestCombo(0);
    setAnswered(0);
    setPop(null);
    setChResult(null);
    timeRef.current = RUN_SECONDS;
    lastTickSec.current = RUN_SECONDS;
    setTimeLeft(RUN_SECONDS);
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

  /* the clock — 10Hz so the bar drains smoothly and penalties feel instant */
  useEffect(() => {
    if (phase !== "run") return;
    const iv = setInterval(() => {
      timeRef.current = Math.max(0, timeRef.current - 0.1);
      setTimeLeft(timeRef.current);
      const whole = Math.ceil(timeRef.current);
      if (whole <= 10 && whole >= 1 && whole !== lastTickSec.current) {
        lastTickSec.current = whole;
        sfx.tick();
      }
      if (timeRef.current <= 0) setPhase("over");
    }, 100);
    return () => clearInterval(iv);
  }, [phase]);

  const flashPop = (text: string) => {
    setPop(text);
    setTimeout(() => setPop(null), 800);
  };

  const answer = useCallback(
    (correct: boolean) => {
      if (phaseRef.current !== "run") return;
      setAnswered((a) => a + 1);
      if (correct) {
        const nextCombo = combo + 1;
        const mult = Math.min(5, 1 + Math.floor(nextCombo / 5));
        const inFever = nextCombo >= FEVER_AT;
        const gained = 10 * mult * (inFever ? 2 : 1);
        setPoints((p) => p + gained);
        setCombo(nextCombo);
        setBestCombo((b) => Math.max(b, nextCombo));
        if (nextCombo === FEVER_AT) {
          sfx.levelUp();
          flashPop("🔥 FEVER MODE!! 🔥");
        } else if (nextCombo === 20) {
          sfx.levelUp();
          flashPop("👑 GODLIKE!!");
        } else if (nextCombo === 15) {
          sfx.levelUp();
          flashPop("⚡ UNSTOPPABLE!");
        } else if (nextCombo === 5) {
          sfx.levelUp();
          flashPop("🔥 5 CHAIN!");
        } else if (inFever) {
          sfx.pop();
          flashPop(`+${gained}`);
        } else {
          sfx.correct();
          flashPop(`+${gained}`);
        }
      } else {
        sfx.wrong();
        setCombo(0);
        timeRef.current = Math.max(0, timeRef.current - WRONG_PENALTY);
        setTimeLeft(timeRef.current);
        setShake(true);
        setTimeout(() => setShake(false), 350);
        flashPop(`💥 −${WRONG_PENALTY}s`);
      }
      setQIndex((i) => i + 1);
    },
    [combo]
  );

  /* score recording */
  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "blitz",
        lang,
        score: points,
        detail: `${answered} answered · best combo ${bestCombo}`,
        at: Date.now(),
      });
      if (challenge.active) setChResult(challenge.finish(points));
    }
    if (phase !== "over") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (!ready || !unlock.unlocked) return null;

  const q = questions[qIndex % Math.max(1, questions.length)];
  const timeFrac = timeLeft / RUN_SECONDS;
  const urgent = timeLeft <= 10;

  return (
    <AppShell accentClass={meta.accentClass} tabs={phase !== "run"} scriptLang={lang}>
      {/* ── menu ── */}
      {phase === "menu" && (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <Mascot pose="idle" size={88} />
          <h1 className="display mt-5 text-2xl text-brand-a">WORD BLITZ</h1>
          <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
            60 seconds on the clock. Chain answers to stack the <span className="text-brand-b">×multiplier</span> — ten
            in a row ignites <span className="text-brand-a">FEVER MODE</span> for double points. Wrong answers burn 3
            seconds.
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
                ▶ START THE CLOCK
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
        <div className={clsx("relative isolate flex min-h-[calc(100dvh-40px)] flex-col pb-4", shake && "screen-shake")}>
          {fever && <div className="hype-pulse pointer-events-none absolute inset-0 -z-10" aria-hidden />}
          {/* HUD */}
          <div className="display flex items-center justify-between text-[11px]">
            <button onClick={() => setPhase("menu")} aria-label="Quit run" className="glass pressable px-3 py-2 text-ink-faint">
              ✕
            </button>
            <div className={clsx("glass flex items-center gap-3 px-4 py-2", fever && "fever-glow")}>
              <span key={points} className="score-bump text-brand-b">
                {points}
              </span>
              <span className={clsx(multiplier > 1 ? "text-brand-a" : "text-ink-faint")}>
                ×{multiplier}
                {fever ? "×2" : ""}
              </span>
            </div>
            <div className={clsx("glass px-4 py-2", urgent ? "text-bad" : "text-ink-dim")}>{Math.ceil(timeLeft)}s</div>
          </div>

          {/* time bar */}
          <div className="tint mt-3 h-4" style={{ border: "3px solid var(--outline)" }}>
            <div
              className="h-full"
              style={{
                width: `${timeFrac * 100}%`,
                background: urgent ? "var(--bad)" : fever ? "var(--brand-a)" : "var(--brand-b)",
                transition: "width 100ms linear",
              }}
            />
          </div>

          {/* combo meter */}
          <div className="display mt-2 flex items-center justify-between text-[10px] text-ink-faint">
            <span>
              COMBO{" "}
              <span className={clsx(combo >= 5 ? "hype-text text-sm" : combo > 0 ? "text-brand-a" : "text-ink-faint")}>
                {combo > 0 ? `${combo} 🔗` : "—"}
              </span>
            </span>
            <span>{fever ? <span className="hype-text">🔥 FEVER ×2 🔥</span> : `FEVER AT ${FEVER_AT}`}</span>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={points} />}

          {/* prompt */}
          <GlassCard bright className={clsx("relative mt-4 px-4 py-8 text-center", fever && "fever-glow")}>
            <p className="display text-[9px] uppercase text-ink-faint">
              {q.promptTarget ? "What does it mean?" : "Which word is it?"}
            </p>
            <p className={clsx("mt-2 text-3xl font-bold leading-tight", q.promptTarget && meta.fontClass)}>{q.prompt}</p>
            {pop && (
              <div key={answered} className="pointer-events-none absolute inset-x-0 -top-3 z-20 flex justify-center">
                <span className="px-float pop-text display text-base">
                  {pop}
                  <PixelSparkle className="ml-1 inline-block" />
                </span>
              </div>
            )}
          </GlassCard>

          {/* choices */}
          <div className="mt-4 grid grid-cols-1 gap-2">
            {q.options.map((o, i) => (
              <button
                key={`${qIndex}-${i}`}
                onClick={() => answer(o.correct)}
                className={clsx(
                  "pressable glass px-4 py-3.5 text-center text-xl leading-tight hover:bg-glass-strong",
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
            <Mascot pose={chResult.stars > 0 ? "cheer" : "happy"} size={80} />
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
            <Mascot pose={points > (best?.score ?? 0) ? "cheer" : "happy"} size={80} />
            <h1 className="display mt-5 text-xl text-brand-a">TIME&apos;S UP!</h1>
            <p className="mt-3 text-lg text-ink-dim">
              <span className="display text-brand-b">{points} PTS</span> · {answered} answered
            </p>
            <p className="display mt-2 text-[11px] text-ink-faint">BEST COMBO {bestCombo} 🔗</p>
            {best && points > best.score && <p className="pop-text display mt-2 text-[11px]">NEW BEST!</p>}
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ ONE MORE MINUTE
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
