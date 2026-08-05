"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot, PixelSparkle } from "@/components/Mascot";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, playableCount, useLexi } from "@/lib/store";
import { makeQuestions } from "@/lib/gameQuestions";
import { DEFAULT_SCRIPT, LANGUAGE_META } from "@/lib/types";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Word Army v3 — a 3D runner road, reference-style.
 *
 * Your Pip crowd runs down a perspective road. Every wave, THREE word
 * gates rise on the horizon and rush toward you; drag your finger to
 * steer the crowd into the correct lane. Right gate ×2, wrong gate
 * −half. Ten waves, then the crowd charges the boss wall.
 *
 * Pseudo-3D: gates/stripes live at a world distance z ∈ [0..FAR] and are
 * projected each frame to screen y + scale — old-school racer style,
 * no WebGL, stays perfectly pixel.
 */

const WAVES = 10;
const BOSS_HP = 64;
const ARMY_CAP = 512;
const MAX_SPRITES = 32;
const FAR = 1000;
const HORIZON = 0.16; // fraction of field height
const ROAD_TOP_W = 0.3; // road width at horizon (fraction)
const ROAD_BOT_W = 0.96;

type Phase = "menu" | "playing" | "clash" | "over";

interface WaveSpec {
  prompt: string;
  promptTarget: boolean;
  lanes: { label: string; correct: boolean; targetScript: boolean }[]; // exactly 3
}

/** distance → vertical position (0 horizon … 1 bottom) with foreshortening */
const proj = (z: number) => Math.pow(1 - z / FAR, 2.1);

export default function WordArmyPage() {
  return (
    <Suspense fallback={null}>
      <WordArmy />
    </Suspense>
  );
}

function WordArmy() {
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
  const best = bestScore(scores, "army");

  const [phase, setPhase] = useState<Phase>("menu");
  const [waves, setWaves] = useState<WaveSpec[]>([]);
  const [waveIndex, setWaveIndex] = useState(0);
  const [army, setArmy] = useState(1);
  const [peak, setPeak] = useState(1);
  const [correct, setCorrect] = useState(0);
  const [laneFlash, setLaneFlash] = useState<null | { lane: number; good: boolean }>(null);
  const [pop, setPop] = useState<null | { text: string; good: boolean }>(null);
  const [bossHp, setBossHp] = useState(BOSS_HP);
  const [clashArmy, setClashArmy] = useState(0);
  const [won, setWon] = useState(false);
  const challenge = useLevelChallenge("army");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);

  const fieldRef = useRef<HTMLDivElement>(null);
  const gateRef = useRef<HTMLDivElement>(null);
  const armyRef = useRef<HTMLDivElement>(null);
  const stripeRefs = useRef<(HTMLDivElement | null)[]>([]);
  const raf = useRef(0);
  const gateZ = useRef(FAR);
  const armyX = useRef(0); // -1 .. 1 across the road
  const resolving = useRef(false);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const waveRef = useRef(waveIndex);
  waveRef.current = waveIndex;
  const armyCountRef = useRef(army);
  armyCountRef.current = army;
  const peakRef = useRef(peak);
  peakRef.current = peak;

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  /* ── setup ────────────────────────────────────────────────── */

  const start = () => {
    const qs = makeQuestions(lang, WAVES, progress, Math.random, scriptPref);
    if (qs.length === 0) return; // not enough un-shelved words
    const specs: WaveSpec[] = qs.map((q) => {
      // build exactly 3 lanes; small collections may give 2 options → pad
      const opts = [...q.options];
      while (opts.length < 3) opts.push(opts[opts.length - 1] === opts[0] ? opts[opts.length - 1] : opts[0]);
      const lanes = opts.slice(0, 3);
      // make sure exactly one correct lane survives padding
      const firstCorrect = lanes.findIndex((o) => o.correct);
      const cleaned = lanes.map((o, i) => ({ ...o, correct: i === firstCorrect }));
      return { prompt: q.prompt, promptTarget: q.promptTarget, lanes: cleaned };
    });
    setWaves(specs);
    setWaveIndex(0);
    setArmy(1);
    setPeak(1);
    setCorrect(0);
    setLaneFlash(null);
    setPop(null);
    setBossHp(BOSS_HP);
    setWon(false);
    setChResult(null);
    gateZ.current = FAR;
    armyX.current = 0;
    resolving.current = false;
    setPhase("playing");
  };

  /* ── projection loop ──────────────────────────────────────── */

  useEffect(() => {
    if (phase !== "playing") return;
    let last = performance.now();
    let stripePhase = 0;
    const step = (now: number) => {
      if (phaseRef.current !== "playing") return;
      const dt = Math.min(40, now - last) / 1000;
      last = now;
      const field = fieldRef.current;
      if (field) {
        const H = field.clientHeight;
        const W = field.clientWidth;
        const horizonY = H * HORIZON;
        const speed = (reduceMotion ? 240 : 330) + waveRef.current * 22;

        /* gates approach */
        if (!resolving.current) {
          gateZ.current -= speed * dt;
          if (gateZ.current <= 30) resolveWave();
        }
        const t = proj(Math.max(0, gateZ.current));
        const y = horizonY + (H - 60 - horizonY) * t;
        const scale = 0.22 + 0.78 * t;
        if (gateRef.current) {
          gateRef.current.style.transform = `translateY(${y}px) scale(${scale})`;
          gateRef.current.style.opacity = String(0.35 + 0.65 * t);
        }

        /* road stripes scroll toward camera (sells the speed) */
        stripePhase = (stripePhase + speed * dt) % (FAR / 4);
        stripeRefs.current.forEach((el, i) => {
          if (!el) return;
          const z = ((FAR / 4) * i + (FAR / 4) - stripePhase) % FAR;
          const st = proj(z);
          el.style.transform = `translateY(${horizonY + (H - 40 - horizonY) * st}px) scaleX(${0.2 + 0.8 * st})`;
          el.style.opacity = String(0.15 + 0.4 * st);
        });

        /* army follows the finger */
        if (armyRef.current) {
          const roadHalf = (W * ROAD_BOT_W) / 2 - 34;
          armyRef.current.style.transform = `translateX(${(W / 2) + armyX.current * roadHalf}px)`;
        }
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, reduceMotion]);

  const resolveWave = () => {
    if (resolving.current) return;
    resolving.current = true;
    const spec = waves[waveRef.current];
    const lane = armyX.current < -0.33 ? 0 : armyX.current > 0.33 ? 2 : 1;
    const chosen = spec.lanes[lane];
    setLaneFlash({ lane, good: chosen.correct });

    if (chosen.correct) {
      sfx.correct();
      sfx.march();
      setCorrect((c) => c + 1);
      setArmy((a) => {
        const next = Math.min(ARMY_CAP, a * 2);
        setPeak((p) => Math.max(p, next));
        setPop({ text: `×2 → ${next}`, good: true });
        return next;
      });
    } else {
      sfx.wrong();
      setArmy((a) => {
        const next = Math.max(1, Math.floor(a / 2));
        setPop({ text: `−half → ${next}`, good: false });
        return next;
      });
    }

    setTimeout(() => {
      setLaneFlash(null);
      setPop(null);
      if (phaseRef.current === "playing" && challenge.active && challenge.shouldEnd(peakRef.current)) {
        /* map challenge: hitting the 3★ peak ends the march in triumph */
        sfx.fanfare();
        setPhase("over");
      } else if (waveRef.current + 1 >= WAVES) {
        setPhase("clash");
      } else {
        setWaveIndex((i) => i + 1);
        gateZ.current = FAR;
        resolving.current = false;
      }
    }, reduceMotion ? 250 : 480);
  };

  /* ── clash ────────────────────────────────────────────────── */

  useEffect(() => {
    if (phase !== "clash") return;
    setClashArmy(armyCountRef.current);
    let hp = BOSS_HP;
    let troops = armyCountRef.current;
    if (reduceMotion) {
      const victorious = troops >= BOSS_HP;
      setBossHp(Math.max(0, hp - troops));
      setClashArmy(Math.max(0, troops - hp));
      setWon(victorious);
      if (victorious) sfx.fanfare();
      else sfx.collapse();
      const t = setTimeout(() => setPhase("over"), 600);
      return () => clearTimeout(t);
    }
    const timer = setInterval(() => {
      const bite = Math.max(1, Math.floor(troops / 20));
      troops -= bite;
      hp -= bite;
      sfx.tick();
      if (hp <= 0 || troops <= 0) {
        clearInterval(timer);
        const victorious = hp <= 0;
        setBossHp(Math.max(0, hp));
        setClashArmy(Math.max(0, troops));
        setWon(victorious);
        if (victorious) sfx.fanfare();
        else sfx.collapse();
        setTimeout(() => setPhase("over"), 900);
      } else {
        setBossHp(hp);
        setClashArmy(troops);
      }
    }, 90);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  /* ── input: hold & move across the road ───────────────────── */

  const steer = useCallback((clientX: number) => {
    const field = fieldRef.current;
    if (!field) return;
    const rect = field.getBoundingClientRect();
    const n = ((clientX - rect.left) / rect.width) * 2 - 1;
    armyX.current = Math.min(1, Math.max(-1, n * 1.15));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phaseRef.current !== "playing") return;
      if (e.key === "ArrowLeft") armyX.current = Math.max(-1, armyX.current - 0.18);
      if (e.key === "ArrowRight") armyX.current = Math.min(1, armyX.current + 0.18);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ── score ────────────────────────────────────────────────── */

  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "army",
        lang,
        score: peak,
        detail: `${correct}/${WAVES} gates · ${won ? "wall broken" : "wall held"}`,
        at: Date.now(),
      });
      if (challenge.active) setChResult(challenge.finish(peak));
    }
    if (phase !== "over") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (!ready || !unlock.unlocked) return null;

  const spec = waves[waveIndex];

  return (
    <AppShell accentClass={meta.accentClass} tabs={phase === "menu" || phase === "over"} scriptLang={lang}>
      {/* ── menu ── */}
      {phase === "menu" && (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <div className="flex items-end gap-1">
            <Mascot size={40} bounce={false} className="px-march" />
            <Mascot size={56} bounce={false} className="px-march [animation-delay:0.12s]" />
            <Mascot size={40} bounce={false} className="px-march [animation-delay:0.24s]" />
          </div>
          <h1 className="display mt-5 text-2xl text-brand-a">WORD ARMY</h1>
          <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
            Your crowd runs the road. <span className="text-brand-b">Drag to steer</span> into the gate with the right
            word — of three. Correct ×2, wrong −half. Smash the {BOSS_HP} HP wall!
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
            <div className="mt-8 w-full max-w-xs">
              <GlassCard block="pink" className="p-4 text-center">
                <p className="display text-[10px] leading-relaxed">NOT ENOUGH WORDS</p>
                <p className="mt-2 text-sm text-ink-dim">
                  Only {playable} of your {meta.name} words are active — the rest are shelved. Un-shelve some, or
                  collect more.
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
          ) : (
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ MARCH OUT
              </GlowButton>
              <Link href="/games" className="display text-[10px] text-ink-faint hover:text-brand-a">
                ← BACK TO ARCADE
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── playing ── */}
      {phase === "playing" && spec && (
        <div className="flex min-h-[calc(100dvh-40px)] flex-col pb-4">
          {/* HUD */}
          <div className="display flex items-center justify-between text-[11px]">
            <button onClick={() => setPhase("menu")} aria-label="Quit run" className="glass pressable px-3 py-2 text-ink-faint">
              ✕
            </button>
            <div className="glass px-4 py-2">
              WAVE <span className="text-brand-b">{waveIndex + 1}</span>/{WAVES}
            </div>
            <div className="glass px-4 py-2 text-brand-a">{army} ⛨</div>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={peak} />}

          {/* prompt */}
          <GlassCard bright className="mt-3 px-4 py-2.5 text-center">
            <p className="display text-[9px] uppercase text-ink-faint">
              {spec.promptTarget ? "Run to the meaning" : "Run to the word"}
            </p>
            <p className={clsx("mt-0.5 text-2xl font-bold leading-tight", spec.promptTarget && meta.fontClass)}>
              {spec.prompt}
            </p>
          </GlassCard>

          {/* 3D road */}
          <div
            ref={fieldRef}
            onPointerDown={(e) => steer(e.clientX)}
            onPointerMove={(e) => e.buttons > 0 && steer(e.clientX)}
            className="relative mt-2 flex-1 touch-none overflow-hidden"
            style={{ border: "3px solid var(--outline)", background: "var(--void-2)", minHeight: 330 }}
            aria-label="3D road — hold and move to steer your running crowd"
          >
            {/* sky + horizon glow */}
            <div
              className="absolute inset-x-0 top-0"
              style={{
                height: `${HORIZON * 100}%`,
                background: "linear-gradient(to bottom, var(--void) 20%, color-mix(in oklab, var(--acc-a) 22%, var(--void)) 100%)",
                borderBottom: "3px solid var(--outline)",
              }}
            />
            {/* road trapezoid */}
            <div
              className="absolute inset-x-0 bottom-0"
              style={{
                top: `${HORIZON * 100}%`,
                background: "linear-gradient(to bottom, #2a1f52, #342767)",
                clipPath: `polygon(${50 - ROAD_TOP_W * 50}% 0, ${50 + ROAD_TOP_W * 50}% 0, ${50 + ROAD_BOT_W * 50}% 100%, ${50 - ROAD_BOT_W * 50}% 100%)`,
              }}
            />
            {/* scrolling cross-stripes */}
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                ref={(el) => {
                  stripeRefs.current[i] = el;
                }}
                className="absolute left-1/2 top-0 h-[3px] w-[70%] -translate-x-1/2 bg-[#fdf2ff]"
                style={{ opacity: 0 }}
              />
            ))}

            {/* the three gates */}
            <div
              ref={gateRef}
              className="absolute left-0 right-0 top-0 origin-top"
              style={{ transform: "translateY(0) scale(0.2)", opacity: 0 }}
            >
              <div className="mx-auto flex w-[86%] gap-1.5">
                {spec.lanes.map((o, i) => (
                  <div
                    key={`${waveIndex}-${i}`}
                    className="flex h-16 flex-1 flex-col items-center justify-center px-1 text-center"
                    style={{
                      background:
                        laneFlash?.lane === i
                          ? laneFlash.good
                            ? "var(--good)"
                            : "var(--bad)"
                          : "rgba(195,155,255,0.30)",
                      border: "3px solid var(--outline)",
                      boxShadow: "inset 2px 2px 0 rgba(255,255,255,0.2), 0 4px 0 0 var(--outline)",
                    }}
                  >
                    <span
                      className={clsx("w-full truncate text-lg font-bold leading-tight", o.targetScript && meta.fontClass)}
                      style={{ color: laneFlash?.lane === i ? "#1a0b24" : "var(--ink)" }}
                    >
                      {o.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* effect pop */}
            {pop && (
              <div className="pointer-events-none absolute inset-x-0 top-1/3 z-20 flex justify-center">
                <span className={clsx("px-pop pop-text display text-sm", !pop.good && "!text-bad")}>{pop.text}</span>
              </div>
            )}

            {/* the running crowd */}
            <div ref={armyRef} className="absolute bottom-3 left-0" style={{ transform: "translateX(50%)" }}>
              <ArmyFormation count={army} />
            </div>

            {/* hint */}
            {waveIndex === 0 && !laneFlash && (
              <p className="display pointer-events-none absolute bottom-28 inset-x-0 z-10 text-center text-[9px] text-ink-faint animate-pulse">
                ◄ HOLD & MOVE ►
              </p>
            )}
          </div>
        </div>
      )}

      {/* ── clash ── */}
      {phase === "clash" && (
        <div className="flex min-h-[calc(100dvh-40px)] flex-col items-center justify-center gap-8 pb-10">
          <div className="text-center">
            <p className="display text-[10px] uppercase text-ink-faint">BOSS WALL</p>
            <div
              className="mt-3 flex h-24 w-64 items-center justify-center"
              style={{
                background: "linear-gradient(var(--block-coral), #b23030)",
                border: "3px solid var(--outline)",
                boxShadow: "0 5px 0 0 var(--outline), inset 2px 2px 0 rgba(255,255,255,0.3)",
              }}
            >
              <span className="display text-2xl" style={{ color: "#1a0b24" }}>
                {bossHp} HP
              </span>
            </div>
            <div className="mx-auto mt-2 h-3 w-64 tint" style={{ border: "3px solid var(--outline)" }}>
              <div
                className="h-full"
                style={{ width: `${(bossHp / BOSS_HP) * 100}%`, background: "var(--block-coral)", transition: "width 90ms steps(2)" }}
              />
            </div>
          </div>
          <PixelSparkle className="animate-pulse" />
          <div className="text-center">
            <ArmyFormation count={clashArmy} />
            <p className="display mt-4 text-sm text-brand-a">{clashArmy} ⛨ CHARGING!</p>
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
              score={peak}
              result={chResult}
              isFirstWin={challenge.isFirstWin}
              onRetry={start}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <Mascot pose={won ? "cheer" : "sad"} size={80} />
            <h1 className="display mt-5 text-xl text-brand-a">{won ? "WALL SMASHED!" : "THE WALL HELD"}</h1>
            <p className="mx-auto mt-3 max-w-xs text-lg leading-snug text-ink-dim">
              {won
                ? `${clashArmy} soldiers marched on. ${correct}/${WAVES} gates right — peak army ${peak}.`
                : `The wall had ${bossHp} HP left. ${correct}/${WAVES} gates right — every correct gate doubles you next time.`}
            </p>
            {best && peak > best.score && <p className="pop-text display mt-2 text-[11px]">NEW BEST!</p>}
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ MARCH AGAIN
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

/* ── mini-Pip crowd, slight perspective squash on back rows ─── */

function ArmyFormation({ count }: { count: number }) {
  const shown = Math.min(count, MAX_SPRITES);
  const positions = useMemo(() => {
    const pts: { x: number; y: number; back: number }[] = [];
    let row = 0;
    let placed = 0;
    while (placed < shown) {
      const inRow = row + 1;
      for (let i = 0; i < inRow && placed < shown; i++) {
        pts.push({ x: (i - (inRow - 1) / 2) * 22, y: -row * 14, back: row });
        placed++;
      }
      row++;
    }
    return pts;
  }, [shown]);

  return (
    <div className="relative -translate-x-1/2" style={{ width: 2, height: 2 }}>
      {positions.map((p, i) => (
        <span
          key={i}
          className="px-march absolute"
          style={{
            left: p.x * (1 - p.back * 0.06),
            top: p.y,
            animationDelay: `${(i % 5) * 0.08}s`,
            transform: `scale(${1 - p.back * 0.08})`,
            zIndex: 30 - p.back,
          }}
        >
          <Mascot size={20} bounce={false} />
        </span>
      ))}
      {count > MAX_SPRITES && (
        <span className="pop-text display absolute -top-16 left-0 -translate-x-1/2 text-[10px]">×{count}</span>
      )}
    </div>
  );
}
