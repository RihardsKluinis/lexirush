"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot } from "@/components/Mascot";
import { FloatText, PixelBurst } from "@/components/Juice";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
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
 * One word rules the board for six full seconds: bonk EVERY Pip that
 * matches it — most rounds several pop up, so a good round is 2–4
 * bonks. When the clock drains the word changes (the board glows to
 * announce it). Streaks stack the multiplier, 8+ sets the board ON
 * FIRE for double points. Two ways to lose a heart (of three): bonk
 * the WRONG Pip, or sleep through a whole word without a single bonk.
 */

const HOLES = 9;
const HEARTS = 3;
const FIRE_AT = 8;
/** one target word owns the board for this long */
const ROUND_MS = 6000;
/** the board glows this long before the word changes */
const CHANGE_WARN_MS = 900;

type Phase = "menu" | "run" | "over";

interface Pip {
  id: number;
  hole: number;
  label: string;
  correct: boolean;
  targetScript: boolean;
  bornAt: number;
  upFor: number;
}

interface Round {
  prompt: string;
  promptTarget: boolean;
  options: { label: string; correct: boolean; targetScript: boolean }[];
}

export default function WhackAWordPage() {
  return (
    <Suspense fallback={null}>
      <WhackAWord />
    </Suspense>
  );
}

function WhackAWord() {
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
  const [roundNum, setRoundNum] = useState(0);
  const [round, setRound] = useState<Round | null>(null);
  const [pips, setPips] = useState<Pip[]>([]);
  const [roundLeft, setRoundLeft] = useState(ROUND_MS);
  const [bonk, setBonk] = useState<{ hole: number; good: boolean; gained?: number } | null>(null);
  const [hearts, setHearts] = useState(HEARTS);
  const [points, setPoints] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [roundHits, setRoundHits] = useState(0);
  const [shake, setShake] = useState(false);
  const challenge = useLevelChallenge("whack");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);

  const questionsRef = useRef<GameQuestion[]>([]);
  const pipId = useRef(0);
  const roundStart = useRef(0);
  const bonkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const streakRef = useRef(0);
  streakRef.current = streak;
  const heartsRef = useRef(HEARTS);
  heartsRef.current = hearts;
  const roundHitsRef = useRef(0);
  roundHitsRef.current = roundHits;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const onFire = streak >= FIRE_AT;
  const multiplier = Math.min(4, 1 + Math.floor(streak / 4)) * (onFire ? 2 : 1);
  /** the board lights up just before the word changes */
  const changeSoon = phase === "run" && roundLeft <= CHANGE_WARN_MS && roundLeft > 0;

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  useEffect(
    () => () => {
      if (bonkTimer.current) clearTimeout(bonkTimer.current);
      if (overTimer.current) clearTimeout(overTimer.current);
    },
    []
  );

  const start = () => {
    const qs = makeQuestions(lang, 200, progress, Math.random, scriptPref);
    if (qs.length === 0) return; // not enough un-shelved words
    questionsRef.current = qs;
    setRoundNum(0);
    setHearts(HEARTS);
    setPoints(0);
    setStreak(0);
    setBestStreak(0);
    setRoundHits(0);
    setPips([]);
    setBonk(null);
    setShake(false);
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

  const bonkPip = (pip: Pip) => {
    if (phaseRef.current !== "run") return;
    setPips((ps) => ps.filter((p) => p.id !== pip.id));
    if (bonkTimer.current) clearTimeout(bonkTimer.current);

    if (pip.correct) {
      const nextStreak = streakRef.current + 1;
      const fire = nextStreak >= FIRE_AT;
      const mult = Math.min(4, 1 + Math.floor(nextStreak / 4)) * (fire ? 2 : 1);
      const age = performance.now() - pip.bornAt;
      const speedBonus = Math.max(0, Math.round(10 * (1 - age / pip.upFor)));
      const gained = (10 + speedBonus) * mult;
      sfx.pop();
      sfx.correct();
      if (fire && nextStreak === FIRE_AT) sfx.levelUp();
      setPoints((p) => p + gained);
      setStreak(nextStreak);
      setBestStreak((b) => Math.max(b, nextStreak));
      setRoundHits((h) => h + 1);
      setBonk({ hole: pip.hole, good: true, gained });
    } else {
      // the ONLY way to lose a heart: bonking the wrong Pip
      sfx.wrong();
      const nextHearts = heartsRef.current - 1;
      setHearts(nextHearts);
      setStreak(0);
      setBonk({ hole: pip.hole, good: false });
      setShake(true);
      setTimeout(() => setShake(false), 350);
      if (nextHearts <= 0) {
        overTimer.current = setTimeout(() => {
          sfx.collapse();
          setPhase("over");
        }, 500);
      }
    }
    bonkTimer.current = setTimeout(() => setBonk(null), 420);
  };

  /* one round = one word for ROUND_MS: pips keep popping, you keep bonking */
  useEffect(() => {
    if (phase !== "run") return;
    const qs = questionsRef.current;
    const q = qs[roundNum % qs.length];
    setRound({ prompt: q.prompt, promptTarget: q.promptTarget, options: q.options });
    setPips([]);
    setRoundHits(0);
    setRoundLeft(ROUND_MS);
    roundStart.current = performance.now();
    if (roundNum > 0) sfx.stack();

    // pips linger long enough to actually read — the pace ramps gently
    const upFor = Math.max(1600, (reduceMotion ? 2800 : 2400) - roundNum * 25);
    const spawnEvery = Math.max(700, 1050 - roundNum * 15);

    const spawnBatch = () => {
      setPips((ps) => {
        const now = performance.now();
        const live = ps.filter((p) => now - p.bornAt < p.upFor);
        const freeHoles = sample(
          Array.from({ length: HOLES }, (_, i) => i).filter((h) => !live.some((p) => p.hole === h)),
          3
        );
        if (freeHoles.length === 0) return live;
        const batch: Pip[] = [];
        const wrongPool = q.options.filter((o) => !o.correct);
        freeHoles.forEach((hole, i) => {
          // every batch leads with a bonkable pip, then distractors
          const opt = i === 0 ? q.options.find((o) => o.correct)! : wrongPool[Math.floor(Math.random() * wrongPool.length)] ?? q.options[0];
          batch.push({ id: pipId.current++, hole, bornAt: now, upFor, ...opt });
        });
        return [...live, ...batch];
      });
    };

    spawnBatch();
    const spawnIv = setInterval(spawnBatch, spawnEvery);
    // 100ms sweep: drain the round bar, duck expired pips
    const tickIv = setInterval(() => {
      const now = performance.now();
      setRoundLeft(Math.max(0, ROUND_MS - (now - roundStart.current)));
      setPips((ps) => ps.filter((p) => now - p.bornAt < p.upFor));
    }, 100);
    const roundTimer = setTimeout(() => {
      if (phaseRef.current !== "run") return;
      if (roundHitsRef.current === 0) {
        // slept through the whole word — that costs a heart
        sfx.wrong();
        const nextHearts = heartsRef.current - 1;
        setHearts(nextHearts);
        setStreak(0);
        setShake(true);
        setTimeout(() => setShake(false), 350);
        if (nextHearts <= 0) {
          overTimer.current = setTimeout(() => {
            sfx.collapse();
            setPhase("over");
          }, 500);
          return;
        }
      } else {
        sfx.tick();
      }
      setRoundNum((n) => n + 1); // the word changes — board glow already warned
    }, ROUND_MS);

    return () => {
      clearInterval(spawnIv);
      clearInterval(tickIv);
      clearTimeout(roundTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, roundNum]);

  /* score recording */
  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "whack",
        lang,
        score: points,
        detail: `${roundNum} words · streak ${bestStreak}`,
        at: Date.now(),
      });
      if (challenge.active) setChResult(challenge.finish(points));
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
            One word rules the board for <span className="text-brand-b">6 seconds</span> — bonk every Pip that matches
            it, then the word changes (the board glows first). 8 straight sets it{" "}
            <span className="hype-text display text-sm">ON FIRE ×2</span>. A <span className="text-bad">wrong bonk</span>{" "}
            costs a heart — and so does <span className="text-bad">skipping a word entirely</span>.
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
      {phase === "run" && round && (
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
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={points} />}

          {/* the word of the round + its clock */}
          <GlassCard bright className={clsx("mt-3 px-4 py-2.5 text-center", onFire && "fever-glow", changeSoon && "edge-glow")}>
            <p className="display text-[9px] uppercase text-ink-faint">
              {changeSoon ? "⚡ new word incoming…" : round.promptTarget ? "Bonk every meaning!" : "Bonk every word!"}
            </p>
            <p
              key={roundNum}
              className={clsx("mt-0.5 text-3xl font-bold leading-tight score-bump", round.promptTarget && meta.fontClass)}
            >
              {round.prompt}
            </p>
            {/* the 6-second clock */}
            <div className="tint mx-auto mt-2 h-2.5 max-w-56" style={{ border: "2px solid var(--outline)" }}>
              <div
                className="h-full"
                style={{
                  width: `${(roundLeft / ROUND_MS) * 100}%`,
                  background: changeSoon ? "var(--brand-a)" : "var(--brand-b)",
                  transition: "width 100ms linear",
                }}
              />
            </div>
          </GlassCard>

          {/* the nine holes — the glow ramps up right before the word changes */}
          <div
            className={clsx("relative mt-3 grid flex-1 grid-cols-3 gap-2 p-3", onFire && "fever-glow")}
            style={{
              border: "3px solid var(--outline)",
              background: changeSoon ? "var(--block-yellow)" : "var(--void-2)",
              transition: "background 300ms ease",
            }}
          >
            {onFire && <div className="hype-pulse pointer-events-none absolute inset-0" aria-hidden />}
            {Array.from({ length: HOLES }, (_, hole) => {
              const pip = pips.find((p) => p.hole === hole);
              const bonked = bonk?.hole === hole;
              return (
                <button
                  key={hole}
                  disabled={!pip}
                  onClick={() => pip && bonkPip(pip)}
                  aria-label={pip ? `Bonk ${pip.label}` : "Empty hole"}
                  className="relative flex min-h-28 items-end justify-center overflow-visible active:scale-[0.97]"
                  style={{ background: "var(--void-3)", border: "3px solid var(--outline)" }}
                >
                  {/* hole shadow */}
                  <div className="absolute inset-x-2 bottom-1 h-2.5" style={{ background: "var(--outline)" }} />
                  {pip && (
                    <div key={pip.id} className={clsx("relative flex w-full flex-col items-center pb-2", !reduceMotion && "px-rise")}>
                      <span
                        className={clsx(
                          "display mb-1 max-w-full px-2 py-1.5 text-[13px] leading-tight",
                          pip.targetScript && meta.fontClass
                        )}
                        style={{
                          background: bonked ? (bonk!.good ? "var(--good)" : "var(--bad)") : "var(--glass)",
                          border: "2px solid var(--outline)",
                          color: bonked ? "var(--ink-on-block)" : undefined,
                        }}
                      >
                        {pip.label}
                      </span>
                      <Mascot size={46} bounce={false} pose={bonked ? (bonk!.good ? "happy" : "sad") : "idle"} />
                    </div>
                  )}
                  {bonked && bonk!.good && (
                    <>
                      <PixelBurst className="left-1/2 top-1/2" />
                      <FloatText className="left-1/2 top-2 -translate-x-1/2 text-base">+{bonk!.gained}</FloatText>
                    </>
                  )}
                </button>
              );
            })}
          </div>

          <p className={clsx("display mt-2 text-center text-[9px]", onFire ? "hype-text" : roundHits === 0 && roundLeft < ROUND_MS / 2 ? "text-bad" : "text-ink-faint")}>
            {onFire
              ? `🔥 ON FIRE ×2 — STREAK ${streak} 🔥`
              : roundHits === 0
                ? `WORD ${roundNum + 1} · NO BONKS YET — A SKIPPED WORD COSTS ❤`
                : `WORD ${roundNum + 1} · ${roundHits} BONKED · STREAK ${streak} 🔗 · ${FIRE_AT} = ON FIRE`}
          </p>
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
            <Mascot pose="sad" size={80} />
            <h1 className="display mt-5 text-xl text-brand-a">THE PIPS WIN!</h1>
            <p className="mt-3 text-lg text-ink-dim">
              <span className="display text-brand-b">{points} PTS</span> · {roundNum} words faced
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
