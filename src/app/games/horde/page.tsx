"use client";

import Link from "next/link";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlowButton } from "@/components/ui/GlowButton";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { sfx } from "@/lib/audio";
import { useRequireOnboarding } from "@/lib/hooks";
import { makeQuestions } from "@/lib/gameQuestions";
import { bestScore, gamesUnlocked, playableCount, useLexi } from "@/lib/store";
import { DEFAULT_SCRIPT, LANGUAGE_META } from "@/lib/types";
import { clsx } from "@/lib/clsx";
import {
  ALLY_BODY,
  ALLY_COLORS,
  createEngine,
  Engine,
  ENEMY_BODY,
  ENEMY_COLORS,
  HudState,
  LEGS_A,
  LEGS_B,
  RunResult,
  START_ARMY,
  WORD_GATES_PER_STAGE,
} from "./engine";

/**
 * Horde Rush — LexiRush's mob-control cabinet.
 *
 * Your Pip horde marches up a neon suspension bridge, auto-firing.
 * Overhead signs flash a word; crash through the gate pair below
 * holding the matching translation. Correct multiplies the horde
 * (rare ×5/×10 jackpots), wrong melts it. Between gates: barrels to
 * shoot open, red squads to mow down, hazard gates to dodge — and a
 * numbered WALL of reds at every stage end that your horde must
 * outnumber. Steering IS the answer: every gate is a vocab rep.
 */

type Phase = "menu" | "run" | "over";

const EMPTY_HUD: HudState = {
  army: START_ARMY,
  score: 0,
  stage: 1,
  streak: 0,
  fever: false,
  segment: "march",
  prompt: "",
  promptCjk: false,
  gateNumber: 1,
  wall: 0,
};

export default function HordeRushPage() {
  return (
    <Suspense fallback={null}>
      <HordeRush />
    </Suspense>
  );
}

function HordeRush() {
  const ready = useRequireOnboarding();
  const router = useRouter();
  const reduceMotion = useReducedMotion();
  const progress = useLexi((s) => s.progress);
  const scores = useLexi((s) => s.scores);
  const recordScore = useLexi((s) => s.recordScore);
  const lang = useLexi((s) => s.profile.lastActiveLang);
  const scriptPref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;

  const meta = LANGUAGE_META[lang];
  const unlock = gamesUnlocked(progress, lang);
  const playable = playableCount(progress, lang);
  const best = bestScore(scores, "horde", lang);

  const [phase, setPhase] = useState<Phase>("menu");
  const [runKey, setRunKey] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<HudState>(EMPTY_HUD);
  const [result, setResult] = useState<RunResult | null>(null);
  const [wasBest, setWasBest] = useState(false);
  const challenge = useLevelChallenge("horde");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const draggingRef = useRef(false);
  const prevBestRef = useRef(0);

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  const startRun = () => {
    if (playable < 2) return;
    sfx.tick();
    prevBestRef.current = best?.score ?? 0;
    setResult(null);
    setWasBest(false);
    setChResult(null);
    setHud(EMPTY_HUD);
    setPaused(false);
    setRunKey((k) => k + 1);
    setPhase("run");
  };

  /* map challenge: hitting the 3★ score ends the run in triumph */
  useEffect(() => {
    if (phase === "run" && challenge.active && challenge.shouldEnd(hud.score)) {
      sfx.fanfare();
      engineRef.current?.endRun();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud.score, phase, challenge.active]);

  useEffect(() => {
    if (phase !== "run" || !canvasRef.current) return;
    const engine = createEngine({
      canvas: canvasRef.current,
      reduceMotion: Boolean(reduceMotion),
      cjkClass: meta.fontClass || "display",
      makeBatch: () => makeQuestions(lang, 24, progress, Math.random, scriptPref),
      onHud: setHud,
      onOver: (res) => {
        setResult(res);
        setWasBest(res.score > prevBestRef.current && prevBestRef.current > 0);
        setPhase("over");
        recordScore({
          game: "horde",
          lang,
          score: res.score,
          detail: `stage ${res.stage} · ${res.correct}/${res.correct + res.wrong} gates · horde ${res.peak}`,
          at: Date.now(),
        });
        if (challenge.active) setChResult(challenge.finish(res.score));
      },
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // the engine reads its config once at run start — re-created per runKey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, runKey]);

  const quitRun = () => {
    engineRef.current?.destroy();
    engineRef.current = null;
    setPaused(false);
    setPhase("menu");
  };

  const togglePause = () => {
    const next = !paused;
    setPaused(next);
    engineRef.current?.setPaused(next);
    sfx.tick();
  };

  const aimAt = (clientX: number, rect: DOMRect) => {
    engineRef.current?.setAim((clientX - rect.left) / rect.width);
  };

  if (!ready || !unlock.unlocked) return null;

  return (
    <AppShell accentClass={meta.accentClass} tabs={phase !== "run"} scriptLang={phase === "run" ? undefined : lang}>
      {phase === "menu" && (
        <div className="flex min-h-[72dvh] flex-col items-center justify-center py-8 text-center">
          <HordeMark />
          <p className="display mt-5 text-[10px] tracking-[0.25em] text-brand-c">MOB-CONTROL CABINET</p>
          <h1 className="display mt-2 text-3xl text-brand-a">HORDE RUSH</h1>
          <p className="mt-4 max-w-sm text-base leading-relaxed text-ink-dim">
            March your Pip horde up the neon bridge. Every overhead sign flashes a word — crash through the gate that
            matches it. Correct grows the horde, wrong melts it, and the red WALL at each stage end is sized to your
            answers: one miss is survivable, two is fatal. Shoot the crates for guns and drop the crowned brutes.
          </p>
          <div className="mt-5 grid w-full max-w-sm grid-cols-3 gap-2 text-left">
            <BriefingCard top="READ THE SIGN" bottom="4 gates a stage" color="var(--brand-b)" />
            <BriefingCard top="ONE MISS MAX" bottom="per wall — or wiped" color="var(--block-coral)" />
            <BriefingCard top="SHOOT CRATES" bottom="for gun upgrades" color="var(--brand-a)" />
          </div>
          {best && (
            <p className="display mt-5 text-[10px] text-ink-faint">
              BEST <span className="text-brand-b">{best.score.toLocaleString()}</span> · {best.detail}
            </p>
          )}
          {challenge.active && challenge.spec && (
            <div className="mt-5 w-full max-w-xs">
              <ChallengeBanner spec={challenge.spec} />
            </div>
          )}
          {playable < 2 ? (
            <div className="glass mt-7 w-full max-w-sm p-5 text-left">
              <p className="display text-xs text-brand-b">NEED TWO ACTIVE WORDS</p>
              <p className="mt-2 text-sm text-ink-dim">
                Collect another {meta.name} word before the horde will march.
              </p>
              <Link href={`/learn/${lang}`} className="mt-4 block">
                <GlowButton full>COLLECT A WORD</GlowButton>
              </Link>
            </div>
          ) : (
            <div className="mt-7 flex w-full max-w-sm flex-col gap-4">
              <GlowButton size="lg" full onClick={startRun}>
                ▶ RELEASE THE HORDE
              </GlowButton>
              <p className="text-xs text-ink-faint">Drag or use ← → to steer · firing is automatic</p>
              <Link href="/games" className="display text-[10px] text-ink-faint hover:text-brand-a">
                ← BACK TO ARCADE
              </Link>
            </div>
          )}
        </div>
      )}

      {phase === "run" && (
        <div className="-mx-3 flex min-h-[calc(100dvh-40px)] flex-col">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                aria-label="Quit run"
                onClick={quitRun}
                className="glass pressable display h-10 w-10 text-xs text-ink-faint"
              >
                ✕
              </button>
              <button
                type="button"
                aria-label={paused ? "Resume" : "Pause"}
                onClick={togglePause}
                className="glass pressable display h-10 w-10 text-xs text-brand-b"
              >
                {paused ? "▶" : "❚❚"}
              </button>
            </div>
            <div className="min-w-0 flex-1 text-center">
              <p className="display text-[9px] tracking-[0.18em] text-brand-c">
                STAGE {hud.stage} · GATE {Math.min(hud.gateNumber, WORD_GATES_PER_STAGE)}/{WORD_GATES_PER_STAGE}
              </p>
              {hud.segment === "march" && hud.prompt ? (
                <p
                  key={hud.prompt}
                  className={clsx(
                    "score-bump mt-0.5 truncate text-2xl font-black text-brand-a",
                    hud.promptCjk ? `font-${lang}` : "display"
                  )}
                >
                  {hud.prompt}
                </p>
              ) : hud.segment === "march" ? (
                <p className="display mt-0.5 text-lg text-ink-dim">MARCH!</p>
              ) : hud.segment === "clash" ? (
                <p className="display mt-0.5 truncate text-lg text-bad">CLASH! {hud.wall} REDS LEFT</p>
              ) : (
                <p className="display mt-0.5 text-lg text-brand-b">STAGE CLEARED!</p>
              )}
              {hud.segment === "march" && hud.prompt && (
                <p className="display text-[8px] tracking-[0.16em] text-ink-faint">STEER INTO ITS TRANSLATION</p>
              )}
            </div>
            <div className="glass display flex h-10 min-w-20 items-center justify-center px-2 text-[10px] text-brand-b">
              {hud.score.toLocaleString()}
            </div>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={hud.score} />}

          <div className="relative min-h-0 flex-1 overflow-hidden border-[3px] border-[var(--outline)] bg-void shadow-[0_6px_0_var(--outline)]">
            <canvas
              ref={canvasRef}
              aria-label="Horde Rush bridge. Drag left and right to steer the marching Pip horde into word gates."
              className="block h-[calc(100dvh-170px)] min-h-[500px] max-h-[780px] w-full touch-none select-none"
              onPointerDown={(e) => {
                draggingRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                aimAt(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onPointerMove={(e) => {
                if (draggingRef.current) aimAt(e.clientX, e.currentTarget.getBoundingClientRect());
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
              }}
            />
            <div className="pointer-events-none absolute inset-x-2 top-2 flex justify-between gap-2">
              <div className="border-2 border-[var(--outline)] bg-[rgba(21,13,40,0.88)] px-2.5 py-1 text-center shadow-[0_3px_0_var(--outline)]">
                <p className="display text-[7px] text-ink-faint">HORDE</p>
                <p key={hud.army} className="display score-bump mt-0.5 text-sm text-brand-c">
                  {hud.army}
                </p>
              </div>
              {hud.wall > 0 && (
                <div className="border-2 border-[var(--outline)] bg-[rgba(21,13,40,0.88)] px-2.5 py-1 text-center shadow-[0_3px_0_var(--outline)]">
                  <p className="display text-[7px] text-ink-faint">WALL</p>
                  <p key={hud.wall} className="display score-bump mt-0.5 text-sm text-bad">
                    {hud.wall}
                  </p>
                </div>
              )}
              <div
                className={clsx(
                  "border-2 border-[var(--outline)] px-2.5 py-1 text-center shadow-[0_3px_0_var(--outline)]",
                  hud.fever ? "fever-glow bg-[rgba(21,13,40,0.88)]" : "bg-[rgba(21,13,40,0.88)]"
                )}
              >
                <p className="display text-[7px] text-ink-faint">{hud.fever ? "FEVER ×2" : "STREAK"}</p>
                <p className={clsx("display mt-0.5 text-sm", hud.fever ? "hype-text" : "text-brand-b")}>
                  {hud.fever ? "!!!" : hud.streak > 0 ? `🔥${hud.streak}` : "—"}
                </p>
              </div>
            </div>
            {paused && (
              <button
                type="button"
                onClick={togglePause}
                className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[rgba(10,5,24,0.72)]"
              >
                <span className="display text-2xl text-brand-b">PAUSED</span>
                <span className="display mt-2 text-[10px] text-ink-faint">TAP TO RESUME</span>
              </button>
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center">
              <span className="display bg-[rgba(10,5,24,0.74)] px-3 py-1 text-[8px] tracking-[0.15em] text-ink-faint">
                DRAG TO STEER · AUTO-FIRE
              </span>
            </div>
          </div>
        </div>
      )}

      {phase === "over" && result &&
        (challenge.active && challenge.spec && chResult ? (
          <div className="flex min-h-[75dvh] flex-col items-center justify-center gap-4 py-8 text-center">
            <HordeMark defeated={chResult.stars === 0} />
            <ChallengeResult
              spec={challenge.spec}
              lang={challenge.lang}
              score={result.score}
              result={chResult}
              isFirstWin={challenge.isFirstWin}
              onRetry={startRun}
            />
          </div>
        ) : (
          <div className="flex min-h-[75dvh] flex-col items-center justify-center py-8 text-center">
            <div className="relative">
              <HordeMark defeated />
              <span className="pop-text absolute -right-6 -top-2 rotate-6 text-sm">
                {result.defeat === "wall" ? "WALLED!" : result.defeat === "gate" ? "GATE TRAP!" : "WIPED!"}
              </span>
            </div>
            {wasBest && <p className="pop-text score-bump mt-4 text-base">★ NEW BEST! ★</p>}
            <p className="display mt-5 text-[10px] tracking-[0.2em] text-ink-faint">FINAL SCORE</p>
            <p className="display score-bump mt-1 text-4xl text-brand-b">{result.score.toLocaleString()}</p>
            {result.defeat === "wall" && result.wallStart > 0 && result.wallRemaining <= Math.ceil(result.wallStart * 0.2) && (
              <p className="display mt-3 text-[10px] text-brand-a">
                SO CLOSE — THE WALL HAD ONLY {result.wallRemaining} LEFT!
              </p>
            )}
            <div className="mt-6 grid w-full max-w-sm grid-cols-2 gap-3 text-left">
              <ResultStat label="STAGE REACHED" value={result.stage.toString()} />
              <ResultStat label="PEAK HORDE" value={result.peak.toString()} good />
              <ResultStat label="GATES CORRECT" value={`${result.correct}/${result.correct + result.wrong}`} good />
              <ResultStat label="BEST STREAK" value={result.bestStreak > 0 ? `🔥${result.bestStreak}` : "—"} />
              <ResultStat label="REDS BLASTED" value={result.kills.toString()} />
              <ResultStat label="GEMS GRABBED" value={result.gems.toString()} good />
            </div>
            {result.answers.length > 0 && (
              <div className="glass mt-4 w-full max-w-sm p-4 text-left">
                <p className="display text-[8px] text-ink-faint">WORDS DRILLED THIS RUN</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {result.answers.map((a, i) => (
                    <span
                      key={i}
                      className={clsx(
                        "border-2 border-[var(--outline)] px-2 py-0.5 text-[11px]",
                        a.ok ? "bg-[rgba(124,232,160,0.16)] text-brand-c" : "bg-[rgba(255,93,93,0.16)] text-bad"
                      )}
                    >
                      {a.ok ? "✓" : "✗"} {a.prompt}
                    </span>
                  ))}
                </div>
              </div>
            )}
            <p className="display mt-4 text-[10px] text-brand-c">+{result.xp} RUN XP COLLECTED</p>
            <div className="mt-7 flex w-full max-w-sm flex-col gap-4">
              <GlowButton size="lg" full onClick={startRun}>
                ▶ CHARGE AGAIN
              </GlowButton>
              <Link href="/games">
                <GlowButton variant="glass" full>
                  BACK TO ARCADE
                </GlowButton>
              </Link>
            </div>
          </div>
        ))}
    </AppShell>
  );
}

/* ── small presentational bits ────────────────────────────── */

function BriefingCard({ top, bottom, color }: { top: string; bottom: string; color: string }) {
  return (
    <div className="glass p-3">
      <p className="display text-[10px]" style={{ color }}>
        {top}
      </p>
      <p className="mt-1 text-[11px] text-ink-faint">{bottom}</p>
    </div>
  );
}

function ResultStat({ label, value, good = false }: { label: string; value: string; good?: boolean }) {
  return (
    <div className="glass p-4">
      <p className="display text-[8px] text-ink-faint">{label}</p>
      <p className={`display mt-1 text-xl ${good ? "text-brand-c" : "text-brand-a"}`}>{value}</p>
    </div>
  );
}

/** menu/over marquee: helmet Pips facing a red wall through a gate pair */
function HordeMark({ defeated = false }: { defeated?: boolean }) {
  const ally = defeated ? { ...ALLY_COLORS, H: "#6f6684", P: "#8d8399", K: "#6f6684" } : ALLY_COLORS;
  const grid = [...ALLY_BODY, LEGS_A];
  const enemy = [...ENEMY_BODY, LEGS_B];
  return (
    <svg viewBox="0 0 180 132" width="180" height="132" role="img" aria-label="Pip horde charging a word gate">
      {/* road */}
      <rect x="12" y="10" width="156" height="112" fill="#241a4a" stroke="#0a0518" strokeWidth="5" />
      <rect x="86" y="18" width="6" height="14" fill="rgba(253,242,255,0.28)" />
      <rect x="86" y="44" width="6" height="14" fill="rgba(253,242,255,0.28)" />
      <rect x="86" y="96" width="6" height="14" fill="rgba(253,242,255,0.28)" />
      {/* gate */}
      <rect x="24" y="60" width="60" height="24" fill={defeated ? "#554c69" : "#7cb8ff"} stroke="#0a0518" strokeWidth="4" />
      <rect x="98" y="60" width="60" height="24" fill={defeated ? "#453c5b" : "#c39bff"} stroke="#0a0518" strokeWidth="4" />
      <text x="54" y="77" textAnchor="middle" fontSize="13" fontWeight="900" fill="#1a0b24" fontFamily="monospace">
        ×2
      </text>
      <text x="128" y="77" textAnchor="middle" fontSize="13" fontWeight="900" fill="#1a0b24" fontFamily="monospace">
        −½
      </text>
      {/* enemy row up top */}
      {[30, 78, 126].map((x) => (
        <PixelSprite key={`e${x}`} grid={enemy} colors={ENEMY_COLORS} x={x} y={14} px={2} />
      ))}
      {/* ally wedge at the bottom */}
      <PixelSprite grid={grid} colors={ally} x={66} y={92} px={2.6} />
      <PixelSprite grid={grid} colors={ally} x={38} y={100} px={2.2} />
      <PixelSprite grid={grid} colors={ally} x={104} y={100} px={2.2} />
      {!defeated && (
        <g fill="#ffd24a">
          <rect x="76" y="84" width="3" height="7" />
          <rect x="90" y="80" width="3" height="7" />
        </g>
      )}
    </svg>
  );
}

function PixelSprite({
  grid,
  colors,
  x,
  y,
  px,
}: {
  grid: string[];
  colors: Record<string, string>;
  x: number;
  y: number;
  px: number;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {grid.map((row, ry) =>
        row.split("").map((ch, rx) => {
          const color = colors[ch];
          if (!color) return null;
          return <rect key={`${rx}-${ry}`} x={rx * px} y={ry * px} width={px} height={px} fill={color} />;
        })
      )}
    </g>
  );
}
