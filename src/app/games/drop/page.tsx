"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot } from "@/components/Mascot";
import { FloatText, PixelBurst } from "@/components/Juice";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, isActiveLearningWord, playableCount, useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import { DEFAULT_SCRIPT, displayUsesCjk, displayWord, LANGUAGE_META, VocabEntry } from "@/lib/types";
import { hashSeed, shuffled } from "@/lib/random";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Word Drop — the Suika loop, vocab-fused.
 *
 * A physics jar. Word bubbles and meaning bubbles drop where you aim;
 * when a word touches ITS OWN translation they fuse into a gold orb
 * (+points, chain bonus). Three connected gold stars burst and clear space.
 * Wrong pairs just stack — and the jar keeps filling. Anything resting
 * above the line for a couple of seconds ends the run.
 */

const GRAV = 1500;
const BOUNCE = 0.25;
const FRICTION = 0.995;
const BASE_LINE_FRAC = 0.2;
const MAX_LINE_FRAC = 0.42;
const PRESSURE_EVERY_DROPS = 4;
const PRESSURE_STEP = 0.025;
const PAIR_RELIEF = 0.008;
const BURST_RELIEF = 0.055;
const OVER_MS = 1400;
const CHAIN_MS = 1400;
const RUN_ENTRIES = 6; // distinct words in play per run
const GOLD_BURST_COUNT = 3;
const MATCH_QUEUE_CHANCE = 0.38;
const DROP_COOLDOWN_MS = 180;

type Phase = "menu" | "run" | "over";

interface Bubble {
  id: number;
  entryId: string;
  side: "word" | "meaning";
  label: string;
  cjk: boolean;
  hue: string;
  gold: boolean;
  popping: boolean;
}

interface Fx {
  key: number;
  x: number;
  y: number;
  text: string;
}

const HUES = ["#ff9ad5", "#ffd24a", "#7cb8ff", "#c39bff", "#7ce8c3", "#ff8c69"];

function radiusFor(label: string, gold: boolean): number {
  if (gold) return 44;
  return Math.min(46, Math.max(30, 22 + [...label].length * 3));
}

export default function WordDropPage() {
  return (
    <Suspense fallback={null}>
      <WordDrop />
    </Suspense>
  );
}

function WordDrop() {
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
  const best = bestScore(scores, "drop");

  const pool = useMemo(
    () => entriesForLang(lang).filter((e) => progress[e.id] && isActiveLearningWord(progress[e.id])),
    [lang, progress]
  );

  const [phase, setPhase] = useState<Phase>("menu");
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [current, setCurrent] = useState<Bubble | null>(null);
  const [next, setNext] = useState<Bubble | null>(null);
  const [points, setPoints] = useState(0);
  const [merges, setMerges] = useState(0);
  const [chain, setChain] = useState(0);
  const [fx, setFx] = useState<Fx[]>([]);
  const [danger, setDanger] = useState(false);
  const [shake, setShake] = useState(false);
  const [lineFrac, setLineFrac] = useState(BASE_LINE_FRAC);
  const challenge = useLevelChallenge("drop");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);

  const fieldRef = useRef<HTMLDivElement>(null);
  const aimRef = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const idRef = useRef(1);
  const fxKey = useRef(1);
  const bodies = useRef(new Map<number, { x: number; y: number; vx: number; vy: number; r: number }>());
  const els = useRef(new Map<number, HTMLDivElement>());
  const aimX = useRef(0.5); // 0..1 across the jar
  const overflowAcc = useRef(0);
  const pressureRef = useRef(BASE_LINE_FRAC);
  const dropsTowardPressure = useRef(0);
  const dropLocked = useRef(false);
  const dropUnlockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastMerge = useRef(0);
  const chainRef = useRef(0);
  const burstingGold = useRef(new Set<number>());
  const runEntries = useRef<VocabEntry[]>([]);
  const bubblesRef = useRef<Bubble[]>([]);
  const phaseRef = useRef(phase);

  useEffect(() => {
    bubblesRef.current = bubbles;
    phaseRef.current = phase;
  }, [bubbles, phase]);

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      if (dropUnlockTimer.current) clearTimeout(dropUnlockTimer.current);
    },
    []
  );

  const makeBubble = useCallback(
    (entry: VocabEntry, side: "word" | "meaning"): Bubble => ({
      id: idRef.current++,
      entryId: entry.id,
      side,
      label: side === "word" ? displayWord(entry, scriptPref) : entry.meaning.split("/")[0].trim(),
      cjk: side === "word" && displayUsesCjk(entry, scriptPref),
      hue: HUES[hashSeed(entry.id) % HUES.length],
      gold: false,
      popping: false,
    }),
    [scriptPref]
  );

  /** bias the queue toward completing pairs already sitting in the jar */
  const rollBubble = useCallback((): Bubble => {
    const inJar = bubblesRef.current.filter((b) => !b.gold && !b.popping);
    if (inJar.length > 0 && Math.random() < MATCH_QUEUE_CHANCE) {
      const pick = inJar[Math.floor(Math.random() * inJar.length)];
      const entry = runEntries.current.find((e) => e.id === pick.entryId);
      if (entry) return makeBubble(entry, pick.side === "word" ? "meaning" : "word");
    }
    const entry = runEntries.current[Math.floor(Math.random() * runEntries.current.length)];
    return makeBubble(entry, Math.random() < 0.5 ? "word" : "meaning");
  }, [makeBubble]);

  const start = () => {
    if (pool.length < 2) return;
    // dedupe by meaning so a meaning bubble always has ONE right partner
    const seen = new Set<string>();
    const unique = shuffled(pool).filter((e) => {
      if (seen.has(e.meaning)) return false;
      seen.add(e.meaning);
      return true;
    });
    runEntries.current = unique.slice(0, Math.max(2, Math.min(RUN_ENTRIES, unique.length)));
    bodies.current.clear();
    els.current.clear();
    bubblesRef.current = [];
    overflowAcc.current = 0;
    pressureRef.current = BASE_LINE_FRAC;
    dropsTowardPressure.current = 0;
    dropLocked.current = false;
    if (dropUnlockTimer.current) clearTimeout(dropUnlockTimer.current);
    lastMerge.current = 0;
    chainRef.current = 0;
    burstingGold.current.clear();
    aimX.current = 0.5;
    setBubbles([]);
    setPoints(0);
    setMerges(0);
    setChain(0);
    setFx([]);
    setDanger(false);
    setShake(false);
    setLineFrac(BASE_LINE_FRAC);
    setChResult(null);
    setCurrent(rollBubble());
    setNext(rollBubble());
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

  const addFx = (x: number, y: number, text: string) => {
    const item = { key: fxKey.current++, x, y, text };
    setFx((f) => [...f.slice(-4), item]);
    setTimeout(() => setFx((f) => f.filter((i) => i.key !== item.key)), 900);
  };

  const removeBubble = (id: number, after = 0) => {
    const drop = () => {
      burstingGold.current.delete(id);
      bodies.current.delete(id);
      els.current.delete(id);
      setBubbles((list) => list.filter((b) => b.id !== id));
    };
    if (after > 0) setTimeout(drop, after);
    else drop();
  };

  const changePressure = useCallback((amount: number) => {
    const next = Math.min(MAX_LINE_FRAC, Math.max(BASE_LINE_FRAC, pressureRef.current + amount));
    pressureRef.current = next;
    setLineFrac(next);
  }, []);

  const dropCurrent = useCallback(() => {
    const field = fieldRef.current;
    if (!field || !current || !next || phaseRef.current !== "run" || dropLocked.current) return;
    dropLocked.current = true;
    dropUnlockTimer.current = setTimeout(() => {
      dropLocked.current = false;
    }, DROP_COOLDOWN_MS);
    const W = field.clientWidth;
    const r = radiusFor(current.label, false);
    const x = Math.min(W - r - 4, Math.max(r + 4, aimX.current * W));
    bodies.current.set(current.id, { x, y: r + 6, vx: 0, vy: 120, r });
    setBubbles((list) => [...list, current]);
    dropsTowardPressure.current += 1;
    if (dropsTowardPressure.current >= PRESSURE_EVERY_DROPS) {
      dropsTowardPressure.current = 0;
      changePressure(PRESSURE_STEP);
    }
    sfx.stack();
    setCurrent(next);
    setNext(rollBubble());
  }, [changePressure, current, next, rollBubble]);

  /* physics + merges + overflow */
  useEffect(() => {
    if (phase !== "run") return;
    let last = performance.now();
    const step = (now: number) => {
      if (phaseRef.current !== "run") return;
      const dt = Math.min(32, now - last) / 1000;
      last = now;
      const field = fieldRef.current;
      if (!field) {
        raf.current = requestAnimationFrame(step);
        return;
      }
      const W = field.clientWidth;
      const H = field.clientHeight;
      const lineY = H * pressureRef.current;

      // integrate + walls
      for (const b of bodies.current.values()) {
        b.vy += GRAV * dt;
        b.vx *= FRICTION;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        if (b.x < b.r) {
          b.x = b.r;
          b.vx = Math.abs(b.vx) * BOUNCE;
        } else if (b.x > W - b.r) {
          b.x = W - b.r;
          b.vx = -Math.abs(b.vx) * BOUNCE;
        }
        if (b.y > H - b.r) {
          b.y = H - b.r;
          b.vy = -Math.abs(b.vy) * BOUNCE;
          if (Math.abs(b.vy) < 60) b.vy = 0;
        }
      }

      // pairwise separation (two relaxation passes keeps stacks stable)
      const ids = [...bodies.current.keys()];
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < ids.length; i++) {
          for (let j = i + 1; j < ids.length; j++) {
            const a = bodies.current.get(ids[i])!;
            const b = bodies.current.get(ids[j])!;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
            const overlap = a.r + b.r - dist;
            if (overlap > 0) {
              const nx = dx / dist;
              const ny = dy / dist;
              a.x -= (nx * overlap) / 2;
              a.y -= (ny * overlap) / 2;
              b.x += (nx * overlap) / 2;
              b.y += (ny * overlap) / 2;
              const impact = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
              if (impact > 0) {
                a.vx -= nx * impact * 0.5;
                a.vy -= ny * impact * 0.5;
                b.vx += nx * impact * 0.5;
                b.vy += ny * impact * 0.5;
              }
            }
          }
        }
      }

      // Merge one matching word pair per frame.
      const list = bubblesRef.current;
      let mergedThisFrame = false;
      outer: for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const A = list[i];
          const B = list[j];
          if (A.popping || B.popping) continue;
          const a = bodies.current.get(A.id);
          const b = bodies.current.get(B.id);
          if (!a || !b) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          if (Math.sqrt(dx * dx + dy * dy) > a.r + b.r + 2) continue;

          const isPair = !A.gold && !B.gold && A.entryId === B.entryId && A.side !== B.side;
          if (!isPair) continue;

          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          const chained = now - lastMerge.current < CHAIN_MS;
          chainRef.current = chained ? chainRef.current + 1 : 1;
          lastMerge.current = now;
          setChain(chainRef.current);

          const entry = runEntries.current.find((e) => e.id === A.entryId);
          const gained = 20 + (chainRef.current - 1) * 10;
          sfx.correct();
          if (chainRef.current >= 2) sfx.levelUp();
          setPoints((p) => p + gained);
          setMerges((m) => m + 1);
          changePressure(-PAIR_RELIEF);
          addFx(mx, my, chainRef.current >= 2 ? `CHAIN ×${chainRef.current}! +${gained}` : `+${gained}`);
          removeBubble(A.id);
          removeBubble(B.id);
          const goldBubble: Bubble = {
            id: idRef.current++,
            entryId: A.entryId,
            side: "word",
            label: entry ? displayWord(entry, scriptPref) : A.label,
            cjk: entry ? displayUsesCjk(entry, scriptPref) : A.cjk,
            hue: "#ffd24a",
            gold: true,
            popping: false,
          };
          bodies.current.set(goldBubble.id, { x: mx, y: my, vx: 0, vy: -140, r: radiusFor("", true) });
          setBubbles((l) => [...l.filter((x) => x.id !== A.id && x.id !== B.id), goldBubble]);
          mergedThisFrame = true;
          break outer;
        }
      }

      // Gold stars stay in the jar until three of them form one touching cluster.
      if (!mergedThisFrame) {
        const gold = list.filter((bubble) => bubble.gold && !bubble.popping && !burstingGold.current.has(bubble.id));
        const visited = new Set<number>();

        for (const first of gold) {
          if (visited.has(first.id)) continue;
          const component: Bubble[] = [];
          const pending = [first];
          visited.add(first.id);

          while (pending.length > 0) {
            const candidate = pending.pop()!;
            component.push(candidate);
            const candidateBody = bodies.current.get(candidate.id);
            if (!candidateBody) continue;

            for (const other of gold) {
              if (visited.has(other.id)) continue;
              const otherBody = bodies.current.get(other.id);
              if (!otherBody) continue;
              const dx = otherBody.x - candidateBody.x;
              const dy = otherBody.y - candidateBody.y;
              if (Math.sqrt(dx * dx + dy * dy) <= candidateBody.r + otherBody.r + 2) {
                visited.add(other.id);
                pending.push(other);
              }
            }
          }

          if (component.length < GOLD_BURST_COUNT) continue;
          const burst = component.slice(0, GOLD_BURST_COUNT);
          const burstBodies = burst
            .map((bubble) => bodies.current.get(bubble.id))
            .filter((body): body is NonNullable<typeof body> => Boolean(body));
          if (burstBodies.length < GOLD_BURST_COUNT) continue;

          const mx = burstBodies.reduce((sum, body) => sum + body.x, 0) / GOLD_BURST_COUNT;
          const my = burstBodies.reduce((sum, body) => sum + body.y, 0) / GOLD_BURST_COUNT;
          const chained = now - lastMerge.current < CHAIN_MS;
          chainRef.current = chained ? chainRef.current + 1 : 1;
          lastMerge.current = now;
          setChain(chainRef.current);

          const gained = 90 + (chainRef.current - 1) * 15;
          const burstIds = new Set(burst.map((bubble) => bubble.id));
          burst.forEach((bubble) => burstingGold.current.add(bubble.id));
          sfx.fanfare();
          setPoints((p) => p + gained);
          changePressure(-BURST_RELIEF);
          addFx(mx, my, `3-STAR BURST! +${gained}`);
          setBubbles((currentBubbles) =>
            currentBubbles.map((bubble) => (burstIds.has(bubble.id) ? { ...bubble, popping: true } : bubble))
          );
          burst.forEach((bubble) => removeBubble(bubble.id, 300));
          break;
        }
      }

      // render transforms
      for (const [id, b] of bodies.current) {
        const el = els.current.get(id);
        if (el) el.style.transform = `translate(-50%, -50%) translate(${b.x}px, ${b.y}px)`;
      }

      // aiming bubble follows the pointer
      if (aimRef.current) {
        aimRef.current.style.left = `${aimX.current * 100}%`;
      }

      // chain expires quietly when no merge lands inside the window
      if (chainRef.current > 0 && now - lastMerge.current > CHAIN_MS) {
        chainRef.current = 0;
        setChain(0);
      }

      // overflow: something resting above the line for too long
      let above = false;
      for (const b of bodies.current.values()) {
        if (b.y - b.r < lineY && Math.abs(b.vy) < 50 && Math.abs(b.vx) < 50) above = true;
      }
      overflowAcc.current = above ? overflowAcc.current + dt * 1000 : 0;
      setDanger(above);
      if (overflowAcc.current > OVER_MS) {
        sfx.collapse();
        setShake(true);
        setTimeout(() => setPhase("over"), 420);
        return;
      }

      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  /* score recording */
  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "drop",
        lang,
        score: points,
        detail: `${merges} merges`,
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
          <h1 className="display mt-5 text-2xl text-brand-a">WORD DROP</h1>
          <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
            A jar, gravity, and your words. Drop each bubble onto{" "}
            <span className="text-brand-b">its own translation</span> to make a gold star — connect{" "}
            <span className="text-brand-a">three gold stars</span> to burst them. Every four drops lowers the danger
            line; matches buy space and a 3-star burst gives the biggest relief.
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
                ▶ OPEN THE JAR
              </GlowButton>
              <Link href="/games" className="display text-[10px] text-ink-faint hover:text-brand-a">
                ← BACK TO ARCADE
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── run ── */}
      {phase === "run" && current && (
        <div className={clsx("flex min-h-[calc(100dvh-40px)] flex-col pb-4", shake && "screen-shake")}>
          {/* HUD */}
          <div className="display flex items-center justify-between text-[11px]">
            <button onClick={() => setPhase("menu")} aria-label="Quit run" className="glass pressable px-3 py-2 text-ink-faint">
              ✕
            </button>
            <div className={clsx("glass flex items-center gap-3 px-4 py-2", chain >= 2 && "fever-glow")}>
              <span key={points} className="score-bump text-brand-b">
                {points}
              </span>
              {chain >= 2 && <span className="hype-text">⛓×{chain}</span>}
            </div>
            <div className="glass flex items-center gap-2 px-3 py-2 text-ink-dim">
              NEXT{" "}
              <span
                className={clsx("display px-1.5 py-0.5 text-[10px]", next?.cjk && meta.fontClass)}
                style={{ background: next?.hue, color: "var(--ink-on-block)", border: "2px solid var(--outline)" }}
              >
                {next?.label}
              </span>
            </div>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={points} />}

          <div className="mt-2 flex items-center gap-2 text-[9px] text-ink-faint">
            <span className="display shrink-0">JAR PRESSURE</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full tint">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${((lineFrac - BASE_LINE_FRAC) / (MAX_LINE_FRAC - BASE_LINE_FRAC)) * 100}%`,
                  background: danger ? "var(--bad)" : "linear-gradient(90deg, var(--acc-b), var(--bad))",
                }}
              />
            </div>
          </div>

          {/* the jar */}
          <div
            ref={fieldRef}
            onPointerMove={(e) => {
              const rect = fieldRef.current?.getBoundingClientRect();
              if (rect) aimX.current = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            }}
            onPointerUp={dropCurrent}
            className="relative mt-3 flex-1 touch-none overflow-hidden select-none"
            style={{
              border: "3px solid var(--outline)",
              borderTop: "none",
              background: "linear-gradient(to bottom, var(--void) 0%, var(--void-2) 40%, var(--void-3) 100%)",
              minHeight: 380,
            }}
            aria-label="The jar — move to aim, tap to drop"
          >
            {/* overflow line */}
            <div
              className={clsx("absolute inset-x-0 z-10", danger && "animate-pulse")}
              style={{
                top: `${lineFrac * 100}%`,
                borderTop: `3px dashed ${danger ? "var(--bad)" : "var(--glass-border-soft)"}`,
              }}
            />
            {danger && (
              <p className="display absolute inset-x-0 z-10 text-center text-[9px] text-bad" style={{ top: `calc(${lineFrac * 100}% + 6px)` }}>
                ⚠ TOO FULL — MERGE SOMETHING!
              </p>
            )}

            {/* aiming bubble */}
            <div ref={aimRef} className="pointer-events-none absolute top-2 z-20 -translate-x-1/2" style={{ left: "50%" }}>
              <BubbleFace bubble={current} fontClass={meta.fontClass} aiming />
              <div className="mx-auto h-6 w-0 border-l-2 border-dashed border-[var(--glass-border-soft)]" />
            </div>

            {/* settled bubbles */}
            {bubbles.map((b) => (
              <div
                key={b.id}
                ref={(el) => {
                  if (el) els.current.set(b.id, el);
                }}
                className="absolute left-0 top-0 z-10 will-change-transform"
                style={{ transform: "translate(-9999px,-9999px)" }}
              >
                <BubbleFace bubble={b} fontClass={meta.fontClass} />
              </div>
            ))}

            {/* merge fx */}
            {fx.map((f) => (
              <div key={f.key} className="pointer-events-none absolute z-30 -translate-x-1/2" style={{ left: f.x, top: f.y }}>
                <PixelBurst className="left-1/2 top-0" />
                <FloatText className="left-1/2 -translate-x-1/2 text-base">{f.text}</FloatText>
              </div>
            ))}

            {merges === 0 && bubbles.length < 3 && (
              <p className="display pointer-events-none absolute inset-x-0 bottom-5 z-10 animate-pulse text-center text-[9px] text-ink-faint">
                ◄ MOVE TO AIM · TAP TO DROP ►
              </p>
            )}
          </div>

          <p className="display mt-2 text-center text-[9px] text-ink-faint">
            MATCHES PUSH THE LINE BACK · 3 CONNECTED STARS GIVE BIG RELIEF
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
            <h1 className="display mt-5 text-xl text-brand-a">THE JAR OVERFLOWED!</h1>
            <p className="mt-3 text-lg text-ink-dim">
              <span className="display text-brand-b">{points} PTS</span> · {merges} pairs merged
            </p>
            {best && points > best.score && <p className="pop-text display mt-2 text-[11px]">NEW BEST!</p>}
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ FRESH JAR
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

function BubbleFace({ bubble, fontClass, aiming }: { bubble: Bubble; fontClass: string; aiming?: boolean }) {
  const r = radiusFor(bubble.label, bubble.gold);
  return (
    <div
      className={clsx(
        "flex items-center justify-center text-center leading-none",
        bubble.gold ? "rounded-full" : bubble.side === "word" ? "rounded-full" : "rounded-2xl",
        bubble.popping && "px-pop",
        aiming && "px-bounce"
      )}
      style={{
        width: r * 2,
        height: r * 2,
        background: bubble.gold
          ? "radial-gradient(circle at 32% 28%, #fff3c0 0%, #ffd24a 45%, #c99a1a 100%)"
          : `radial-gradient(circle at 32% 28%, color-mix(in oklab, ${bubble.hue} 65%, #ffffff) 0%, ${bubble.hue} 55%, color-mix(in oklab, ${bubble.hue} 72%, #150d28) 100%)`,
        border: "3px solid var(--outline)",
        boxShadow: bubble.gold
          ? "0 0 0 2px var(--brand-b), 0 4px 0 0 var(--outline)"
          : "0 4px 0 0 var(--outline), inset 2px 2px 0 rgba(255,255,255,0.35)",
        color: "var(--ink-on-block)",
      }}
    >
      <span className={clsx("display block max-w-full overflow-hidden px-1 text-[11px]", bubble.cjk && fontClass)}>
        {bubble.gold ? "★" : bubble.label}
      </span>
    </div>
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
