"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { AudioButton } from "@/components/AudioButton";
import { Mascot, PixelSparkle } from "@/components/Mascot";
import { PixelBurst } from "@/components/Juice";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, playableCount, useLexi } from "@/lib/store";
import { GameQuestion, makeQuestions } from "@/lib/gameQuestions";
import { DEFAULT_SCRIPT, LANGUAGE_META, VocabEntry } from "@/lib/types";
import { hashSeed, mulberry32, todayKey } from "@/lib/random";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Tower Stack v4 — the reference Stack game, isometric 3D, vocab-fused.
 *
 * The slab is ALWAYS gliding over the tower (alternating axes, exactly
 * like Stack). Three word choices sit below: pressing the CORRECT one
 * drops the slab wherever it is at that instant — knowledge and timing
 * in a single tap. Overhang is sliced off and tumbles; a wrong word
 * brings the whole run down. The longer you hesitate, the faster it
 * glides.
 *
 * v4 dresses the climb in real depth: lit slab faces (sheen + shade),
 * a pulsing glow under the glider, gold shockwaves on landing, a sky
 * that darkens into starfield as you rise, altitude milestones, a
 * perfect-streak fever rim and screen shake on the fall.
 */

const H = 26; // layer height (world units)
const BASE = 132; // base slab size
const PERFECT_TOL = 8;
const MIN_OVERLAP = 10;
/* worst-case early drop still overlaps the base (132−100=32 units), so
   full misses only appear once the tower has narrowed — like real Stack */
const SLIDE_RANGE = 100;
const VIEW_W = 400;
const VIEW_H = 460;
const FEVER_STREAK = 3; // consecutive perfects for the fever rim

const PALETTE = ["#ff9ad5", "#ffd24a", "#7cb8ff", "#c39bff", "#7ce8c3", "#ff5d5d"];

type Mode = "endless" | "daily";
type Phase = "menu" | "run" | "over";
type EndReason = "wrong" | "missdrop" | "cleared";

interface Slab {
  id: number;
  x: number;
  y: number;
  w: number; // extent along x
  d: number; // extent along y
  color: string;
}

interface CutPiece extends Slab {
  z: number;
}

/* isometric projection: world (x,y,z) → screen */
const iso = (x: number, y: number, z: number) => ({
  px: x - y,
  py: (x + y) / 2 - z,
});

function slabPolys(s: Slab, z0: number, z1: number) {
  const hw = s.w / 2;
  const hd = s.d / 2;
  const A1 = iso(s.x - hw, s.y - hd, z1);
  const B1 = iso(s.x + hw, s.y - hd, z1);
  const C1 = iso(s.x + hw, s.y + hd, z1);
  const D1 = iso(s.x - hw, s.y + hd, z1);
  const B0 = iso(s.x + hw, s.y - hd, z0);
  const C0 = iso(s.x + hw, s.y + hd, z0);
  const D0 = iso(s.x - hw, s.y + hd, z0);
  const pts = (list: { px: number; py: number }[]) => list.map((p) => `${p.px},${p.py}`).join(" ");
  return {
    top: pts([A1, B1, C1, D1]),
    right: pts([B1, C1, C0, B0]), // +x face
    front: pts([D1, C1, C0, D0]), // +y face
  };
}

function SlabShape({ slab, z0, z1, glow }: { slab: Slab; z0: number; z1: number; glow?: boolean }) {
  const p = slabPolys(slab, z0, z1);
  return (
    <g>
      <polygon points={p.front} fill={`color-mix(in oklab, ${slab.color} 72%, #150d28)`} stroke="var(--outline)" strokeWidth="2" />
      <polygon points={p.right} fill={`color-mix(in oklab, ${slab.color} 46%, #150d28)`} stroke="var(--outline)" strokeWidth="2" />
      <polygon points={p.top} fill={`color-mix(in oklab, ${slab.color} 88%, #ffffff)`} stroke="var(--outline)" strokeWidth="2" />
      {/* lighting pass: sheen across the top, shade down the sides */}
      <polygon points={p.top} fill="url(#slab-sheen)" pointerEvents="none" />
      <polygon points={p.right} fill="url(#slab-shade)" opacity="0.55" pointerEvents="none" />
      <polygon points={p.front} fill="url(#slab-shade)" opacity="0.35" pointerEvents="none" />
      {glow && <polygon points={p.top} className="glide-pulse" fill="none" stroke="var(--brand-b)" strokeWidth="3.5" pointerEvents="none" />}
    </g>
  );
}

/** fixed starfield — deterministic positions so re-renders don't reshuffle */
const STARS = Array.from({ length: 42 }, (_, i) => {
  const r = mulberry32(hashSeed(`star-${i}`));
  return { left: r() * 100, top: r() * 88, size: r() < 0.3 ? 3 : 2, delay: r() * 2 };
});

/** the sky darkens from dusk into open space as the tower climbs */
function skyFor(level: number): string {
  if (level < 5) return "linear-gradient(to top, var(--void-3) 0%, var(--void-2) 62%, #241a4a 100%)";
  if (level < 10) return "linear-gradient(to top, var(--void-2) 0%, var(--void) 65%, #120b22 100%)";
  return "linear-gradient(to top, #1c1236 0%, #0a0518 55%, #06030f 100%)";
}

interface Pop {
  key: number;
  text: string;
  kind: "gain" | "perfect" | "milestone";
}

export default function TowerStackPage() {
  return (
    <Suspense fallback={null}>
      <TowerStack />
    </Suspense>
  );
}

function TowerStack() {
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
  const best = bestScore(scores, "tower");

  const [phase, setPhase] = useState<Phase>("menu");
  const [mode, setMode] = useState<Mode>("endless");
  const [questions, setQuestions] = useState<GameQuestion[]>([]);
  const [level, setLevel] = useState(0); // == qIndex == landed slabs above base
  const [slabs, setSlabs] = useState<Slab[]>([]);
  const [cuts, setCuts] = useState<CutPiece[]>([]);
  const [points, setPoints] = useState(0);
  const [combo, setCombo] = useState(0);
  const [pop, setPop] = useState<Pop | null>(null);
  const [wave, setWave] = useState<{ key: number; px: number; py: number; w: number } | null>(null);
  const [shake, setShake] = useState(false);
  const [endReason, setEndReason] = useState<EndReason>("wrong");
  const [missed, setMissed] = useState<VocabEntry | null>(null);
  const challenge = useLevelChallenge("tower");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);

  const sliderRef = useRef<SVGGElement>(null);
  const raf = useRef(0);
  const slide = useRef({ pos: 0, dir: 1 });
  /** when the current word appeared — the longer you deliberate, the faster
      the slab glides (replaces the old height-based speed ramp) */
  const thinkStart = useRef(0);
  const idRef = useRef(1);
  const popKey = useRef(1);
  const resolving = useRef(false);
  const failTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const slabsRef = useRef(slabs);
  slabsRef.current = slabs;
  const levelRef = useRef(level);
  levelRef.current = level;

  const multiplier = Math.min(5, 1 + Math.floor(level / 4));
  const fever = combo >= FEVER_STREAK;

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      if (failTimer.current) clearTimeout(failTimer.current);
    },
    []
  );

  const start = (m: Mode) => {
    const rand = m === "daily" ? mulberry32(hashSeed(`tower-${lang}-${todayKey()}`)) : Math.random;
    const qs = makeQuestions(lang, 40, progress, rand, scriptPref);
    if (qs.length === 0) return; // not enough un-shelved words
    setQuestions(qs);
    setMode(m);
    setLevel(0);
    setSlabs([{ id: 0, x: 0, y: 0, w: BASE, d: BASE, color: "#4a3585" }]);
    setCuts([]);
    setPoints(0);
    setCombo(0);
    setPop(null);
    setWave(null);
    setShake(false);
    setMissed(null);
    setChResult(null);
    resolving.current = false;
    setPhase("run");
  };

  /* map challenge: hitting the 3★ score ends the run in triumph */
  useEffect(() => {
    if (phase === "run" && challenge.active && challenge.shouldEnd(points)) {
      sfx.fanfare();
      setEndReason("cleared");
      setPhase("over");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, phase, challenge.active]);

  /* the glide never stops until you answer. speed does NOT scale with height —
     it scales with how long you've been staring at the current word, so
     hesitation is what makes the drop harder */
  useEffect(() => {
    if (phase !== "run") return;
    if (reduceMotion) return; // static block; answering = clean drop
    let last = performance.now();
    thinkStart.current = last;
    slide.current = { pos: -SLIDE_RANGE, dir: 1 };
    const BASE_SPEED = mode === "daily" ? 105 : 85;
    const THINK_RAMP = 62; // px/s added per second of deliberation
    const MAX_SPEED = 360;
    const step = (now: number) => {
      if (phaseRef.current !== "run") return;
      const dt = Math.min(40, now - last) / 1000;
      last = now;
      const thinking = (now - thinkStart.current) / 1000;
      const speed = Math.min(MAX_SPEED, BASE_SPEED + thinking * THINK_RAMP);
      const s = slide.current;
      s.pos += s.dir * speed * dt;
      if (s.pos > SLIDE_RANGE) {
        s.pos = SLIDE_RANGE;
        s.dir = -1;
      } else if (s.pos < -SLIDE_RANGE) {
        s.pos = -SLIDE_RANGE;
        s.dir = 1;
      }
      if (sliderRef.current) {
        const alongX = levelRef.current % 2 === 0;
        const { px, py } = alongX ? iso(s.pos, 0, 0) : iso(0, s.pos, 0);
        sliderRef.current.setAttribute("transform", `translate(${px} ${py})`);
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, level, mode, reduceMotion]);

  const showPop = (text: string, kind: Pop["kind"]) => {
    setPop({ key: popKey.current++, text, kind });
    setTimeout(() => setPop((p) => (p?.text === text ? null : p)), 900);
  };

  const fail = (reason: EndReason) => {
    resolving.current = true;
    setEndReason(reason);
    setShake(true);
    failTimer.current = setTimeout(() => setPhase("over"), 420);
  };

  /* answer press = the drop trigger */
  const answer = useCallback(
    (correct: boolean, q: GameQuestion) => {
      if (phaseRef.current !== "run" || resolving.current) return;
      if (!correct) {
        sfx.wrong();
        sfx.collapse();
        setMissed(q.entry);
        fail("wrong");
        return;
      }

      const prev = slabsRef.current[slabsRef.current.length - 1];
      const alongX = levelRef.current % 2 === 0;
      const pos = reduceMotion ? (alongX ? prev.x : prev.y) : slide.current.pos;
      const prevPos = alongX ? prev.x : prev.y;
      const extent = alongX ? prev.w : prev.d;
      const dx = pos - prevPos;
      const overlap = extent - Math.abs(dx);
      const zTop = (levelRef.current + 1) * H;

      if (overlap < MIN_OVERLAP) {
        // right word, but the slab missed the tower completely
        sfx.collapse();
        spawnCut(makeSlab(prev, alongX, pos, extent), zTop);
        fail("missdrop");
        return;
      }

      const perfect = Math.abs(dx) <= PERFECT_TOL;
      let newPos = prevPos + dx / 2;
      let newExtent = overlap;
      if (perfect) {
        newPos = prevPos;
        newExtent = Math.min(BASE, extent + 4);
        setCombo((c) => c + 1);
        sfx.levelUp();
      } else {
        setCombo(0);
        sfx.stack();
        const cutW = extent - overlap;
        const cutPos = dx > 0 ? pos + overlap / 2 : pos - overlap / 2;
        spawnCut(makeSlab(prev, alongX, cutPos, cutW), zTop);
      }

      sfx.correct();
      const gained = 10 * multiplier + (perfect ? 15 : 0);
      setPoints((p) => p + gained);
      const color = PALETTE[levelRef.current % PALETTE.length];
      const landed: Slab = alongX
        ? { id: idRef.current++, x: newPos, y: prev.y, w: newExtent, d: prev.d, color }
        : { id: idRef.current++, x: prev.x, y: newPos, w: prev.w, d: newExtent, color };
      setSlabs((s) => [...s, landed]);

      // gold shockwave where the slab touched down
      const c = iso(landed.x, landed.y, zTop);
      setWave({ key: popKey.current++, px: c.px, py: c.py, w: newExtent });

      const newLevel = levelRef.current + 1;
      if (newLevel % 5 === 0) {
        sfx.fanfare();
        showPop(`⚡ ${newLevel} HIGH! +${gained}`, "milestone");
      } else if (perfect) {
        showPop(combo >= 1 ? `PERFECT ×${combo + 1}! +${gained}` : `PERFECT! +${gained}`, "perfect");
      } else {
        showPop(`+${gained}`, "gain");
      }

      if (newLevel >= questions.length) {
        setEndReason("cleared");
        sfx.fanfare();
        setPhase("over");
      } else {
        setLevel((l) => l + 1);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [questions, multiplier, combo, reduceMotion]
  );

  const makeSlab = (prev: Slab, alongX: boolean, pos: number, extent: number): Slab => ({
    id: idRef.current++,
    x: alongX ? pos : prev.x,
    y: alongX ? prev.y : pos,
    w: alongX ? extent : prev.w,
    d: alongX ? prev.d : extent,
    color: PALETTE[levelRef.current % PALETTE.length],
  });

  const spawnCut = (slab: Slab, zTop: number) => {
    const piece: CutPiece = { ...slab, z: zTop };
    setCuts((c) => [...c, piece]);
    setTimeout(() => setCuts((c) => c.filter((p) => p.id !== piece.id)), 800);
  };

  /* arcade keys: 1/2/3 press the answer buttons */
  const questionsRef = useRef(questions);
  questionsRef.current = questions;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phaseRef.current !== "run") return;
      const idx = ["1", "2", "3"].indexOf(e.key);
      if (idx === -1) return;
      const q = questionsRef.current[levelRef.current];
      const opt = q?.options[idx];
      if (opt) answer(opt.correct, q);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [answer]);

  /* score recording */
  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "tower",
        lang,
        score: points,
        detail: `${slabs.length - 1} high${mode === "daily" ? " · daily" : ""}`,
        at: Date.now(),
      });
      if (challenge.active) setChResult(challenge.finish(points));
    }
    if (phase !== "over") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (!ready || !unlock.unlocked) return null;

  const q = questions[level];
  const cameraY = Math.max(0, level - 3) * H;
  const topSlab = slabs[slabs.length - 1];
  const starsShown = Math.min(STARS.length, level * 4);

  return (
    <AppShell accentClass={meta.accentClass} tabs={phase !== "run"} scriptLang={lang}>
      {/* ── menu ── */}
      {phase === "menu" && (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <Mascot pose="idle" size={88} />
          <h1 className="display mt-5 text-2xl text-brand-a">TOWER STACK</h1>
          <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
            The slab never stops gliding. Press the <span className="text-brand-b">right word</span> to drop it —
            timing and vocab in one tap. Stack past the clouds and into the stars.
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
              <GlowButton size="lg" full onClick={() => start("endless")}>
                ▶ START RUN
              </GlowButton>
              <GlowButton size="lg" variant="glass" full onClick={() => start("daily")}>
                ★ DAILY CHALLENGE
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
            <div className={clsx("glass flex items-center gap-3 px-4 py-2", fever && "fever-glow")}>
              <span key={points} className="score-bump text-brand-b">
                {points}
              </span>
              <span className={clsx(multiplier > 1 ? "text-brand-a" : "text-ink-faint")}>×{multiplier}</span>
            </div>
            <div className="glass px-3 py-2 text-ink-dim">
              ⛰ {level * 4}m
            </div>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={points} />}

          {/* prompt */}
          <GlassCard bright className={clsx("mt-3 px-4 py-2.5 text-center", fever && "fever-glow")}>
            <p className="display text-[9px] uppercase text-ink-faint">
              {fever ? "🔥 PERFECT STREAK — keep it clean!" : q.promptTarget ? "Drop on the meaning!" : "Drop on the word!"}
            </p>
            <p className={clsx("mt-0.5 text-2xl font-bold leading-tight", q.promptTarget && meta.fontClass)}>
              {q.prompt}
            </p>
          </GlassCard>

          {/* isometric scene */}
          <div
            className="relative mt-2 flex-1 overflow-hidden"
            style={{
              border: "3px solid var(--outline)",
              background: skyFor(level),
              minHeight: 250,
            }}
            aria-label="Isometric tower"
          >
            {/* starfield fades in with altitude */}
            {STARS.slice(0, starsShown).map((s, i) => (
              <span
                key={i}
                aria-hidden
                className="absolute"
                style={{
                  left: `${s.left}%`,
                  top: `${s.top}%`,
                  width: s.size,
                  height: s.size,
                  background: "#fdf2ff",
                  opacity: 0.8,
                  animation: `px-twinkle ${1.6 + s.delay}s steps(2, end) infinite`,
                  animationDelay: `${s.delay}s`,
                }}
              />
            ))}

            <svg
              viewBox={`${-VIEW_W / 2} ${-VIEW_H + 60} ${VIEW_W} ${VIEW_H}`}
              className="absolute inset-0 h-full w-full"
              shapeRendering="crispEdges"
            >
              <defs>
                {/* shared lighting gradients — objectBoundingBox, so they fit every slab */}
                <linearGradient id="slab-sheen" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.4" />
                  <stop offset="55%" stopColor="#ffffff" stopOpacity="0.05" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="slab-shade" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06030f" stopOpacity="0" />
                  <stop offset="100%" stopColor="#06030f" stopOpacity="0.55" />
                </linearGradient>
              </defs>

              <g style={{ transform: `translateY(${cameraY}px)`, transition: "transform 300ms steps(4, end)" }}>
                {/* landed slabs */}
                {slabs.map((s, i) => (
                  <SlabShape key={s.id} slab={s} z0={(i - 1) * H} z1={i * H} />
                ))}

                {/* falling cut pieces — tumble as they drop */}
                {cuts.map((c) => (
                  <motion.g
                    key={c.id}
                    initial={{ y: 0, rotate: 0, opacity: 1 }}
                    animate={{ y: 280, rotate: 16, opacity: 0 }}
                    transition={{ duration: 0.75, ease: [0.3, 0, 0.8, 0.4] }}
                  >
                    <SlabShape slab={c} z0={c.z - H} z1={c.z} />
                  </motion.g>
                ))}

                {/* landing shockwave */}
                {wave && (
                  <motion.ellipse
                    key={wave.key}
                    cx={wave.px}
                    cy={wave.py}
                    fill="none"
                    stroke="var(--brand-b)"
                    initial={{ rx: wave.w * 0.35, ry: wave.w * 0.18, opacity: 0.9, strokeWidth: 6 }}
                    animate={{ rx: wave.w * 1.1, ry: wave.w * 0.55, opacity: 0, strokeWidth: 1 }}
                    transition={{ duration: 0.55, ease: "easeOut" }}
                  />
                )}

                {/* gliding slab with pulsing landing guide */}
                <g ref={sliderRef}>
                  <SlabShape
                    slab={{
                      id: -1,
                      x: topSlab.x,
                      y: topSlab.y,
                      w: topSlab.w,
                      d: topSlab.d,
                      color: PALETTE[level % PALETTE.length],
                    }}
                    z0={level * H}
                    z1={(level + 1) * H}
                    glow
                  />
                </g>
              </g>
            </svg>

            {pop && (
              <div key={pop.key} className="pointer-events-none absolute inset-x-0 top-8 z-20 flex justify-center">
                <span
                  className={clsx(
                    "px-float display",
                    pop.kind === "gain" && "pop-text text-sm",
                    pop.kind === "perfect" && "pop-text text-base",
                    pop.kind === "milestone" && "hype-text text-lg"
                  )}
                >
                  {pop.text}
                  {pop.kind !== "gain" && <PixelSparkle className="ml-1 inline-block" />}
                </span>
                {pop.kind !== "gain" && <PixelBurst className="left-1/2 top-6" />}
              </div>
            )}
          </div>

          {/* the three choices — arcade buttons, keys 1·2·3 work too */}
          <div className="mt-2 grid grid-cols-1 gap-2">
            {q.options.map((o, i) => (
              <button
                key={`${level}-${i}`}
                onClick={() => answer(o.correct, q)}
                className={clsx(
                  "pressable glass relative flex items-center px-3 py-2.5 text-lg leading-tight hover:bg-glass-strong",
                  o.targetScript && meta.fontClass
                )}
              >
                <span
                  className="display mr-3 flex h-7 w-7 shrink-0 items-center justify-center text-[10px]"
                  style={{ background: PALETTE[i % PALETTE.length], color: "var(--ink-on-block)", border: "2px solid var(--outline)" }}
                  aria-hidden
                >
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 text-center">{o.label}</span>
                <span className="w-7" aria-hidden />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── game over ── */}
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
              onRetry={() => start(mode)}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <Mascot pose={endReason === "cleared" ? "cheer" : "sad"} size={80} />
            <h1 className="display mt-5 text-xl text-brand-a">
              {endReason === "wrong" ? "WRONG WORD!" : endReason === "missdrop" ? "SLAB LOST!" : "DECK CLEARED!"}
            </h1>
            <p className="mt-3 text-lg text-ink-dim">
              <span className="display text-brand-b">{points} PTS</span> · {slabs.length - 1} layers · ⛰ {(slabs.length - 1) * 4}m
            </p>
            {best && points > best.score && <p className="pop-text display mt-2 text-[11px]">NEW BEST!</p>}

            {missed && (
              <GlassCard className="mt-6 w-full max-w-sm p-5 text-left">
                <p className="display text-[9px] uppercase text-ink-faint">The word that got you</p>
                <div className="mt-2 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className={clsx("text-2xl font-bold", meta.fontClass)}>{missed.headword}</p>
                    <p className="text-base text-ink-dim">{missed.meaning}</p>
                  </div>
                  <AudioButton text={missed.headword} lang={lang} size="sm" slowToggle={false} />
                </div>
                <p className={clsx("mt-3 tint px-3 py-2 text-base leading-snug", meta.fontClass)}>
                  {missed.example.text}
                  <span className="mt-0.5 block text-sm text-ink-faint">{missed.example.translation}</span>
                </p>
              </GlassCard>
            )}

            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={() => start(mode)}>
                ▶ RUN IT BACK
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
