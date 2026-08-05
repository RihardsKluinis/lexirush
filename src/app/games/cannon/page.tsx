"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlowButton } from "@/components/ui/GlowButton";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { entriesForLang } from "@/data/vocab";
import { sfx } from "@/lib/audio";
import { useRequireOnboarding } from "@/lib/hooks";
import { shuffled } from "@/lib/random";
import { bestScore, gamesUnlocked, isActiveLearningWord, playableCount, useLexi } from "@/lib/store";
import {
  DEFAULT_SCRIPT,
  displayUsesCjk,
  displayWord,
  LANGUAGE_META,
  VocabEntry,
} from "@/lib/types";

const WORD_SECONDS = 15;
const WORDS_PER_SECTOR = 3;
const STARTING_ARMY = 4;
const STARTING_SHIELDS = 3;
const MAX_ARMY = 999;
const GATE_TIMES = [0.08, 4.9, 9.72];
const GATE_HOLD_SECONDS = 3.15;
const GATE_TRAVEL_SECONDS = 5.05;

type ScreenPhase = "menu" | "run" | "over";
type Segment = "word" | "boss" | "transition";

interface HudState {
  army: number;
  shields: number;
  score: number;
  xp: number;
  weapon: number;
  sector: number;
  wordNumber: number;
  seconds: number;
  segment: Segment;
  bossName: string;
  bossHp: number;
  bossMaxHp: number;
}

interface RunResult {
  score: number;
  xp: number;
  kills: number;
  correct: number;
  wrong: number;
  sector: number;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  enemy?: boolean;
  dead?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  big?: boolean;
}

interface BaseEntity {
  id: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  speed: number;
  dead?: boolean;
}

interface EnemyEntity extends BaseEntity {
  kind: "enemy";
  variant: 0 | 1 | 2;
  damage: number;
  sway: number;
  originX: number;
}

interface GateEntity extends BaseEntity {
  kind: "gate";
  rowId: number;
  label: string;
  correct: boolean;
  disabled: boolean;
  hitPulse: number;
}

interface XpEntity extends BaseEntity {
  kind: "xp";
  value: number;
}

interface PodEntity extends BaseEntity {
  kind: "pod";
  modifier: "+10" | "×2" | "RAPID";
}

type Entity = EnemyEntity | GateEntity | XpEntity | PodEntity;

interface BossState {
  name: string;
  style: number;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  age: number;
  fireTimer: number;
  minionTimer: number;
  podTimer: number;
  hitFlash: number;
}

interface AnswerEcho {
  prompt: string;
  answer: string;
  modifier: string;
  correct: boolean;
  life: number;
}

interface Simulation {
  w: number;
  h: number;
  dpr: number;
  now: number;
  playerX: number;
  aimX: number;
  army: number;
  shields: number;
  score: number;
  xp: number;
  weapon: number;
  sector: number;
  wordIndex: number;
  target: VocabEntry;
  previousTargetId: string;
  segment: Segment;
  segmentTime: number;
  spawnTimer: number;
  fireTimer: number;
  hudTimer: number;
  gateSpawned: boolean[];
  wordPodSpawned: boolean;
  gateRow: number;
  streak: number;
  kills: number;
  correct: number;
  wrong: number;
  recoil: number;
  shake: number;
  flash: number;
  roadScroll: number;
  transitionText: string;
  nextId: number;
  entities: Entity[];
  bullets: Bullet[];
  enemyBullets: Bullet[];
  particles: Particle[];
  floaters: Floater[];
  boss: BossState | null;
  answerEcho: AnswerEcho | null;
  ended: boolean;
}

interface Engine {
  destroy: () => void;
  setAim: (ratio: number) => void;
  /** end the run through the normal game-over path (map-challenge triumph) */
  endRun: () => void;
}

const EMPTY_HUD: HudState = {
  army: STARTING_ARMY,
  shields: STARTING_SHIELDS,
  score: 0,
  xp: 0,
  weapon: 1,
  sector: 1,
  wordNumber: 1,
  seconds: WORD_SECONDS,
  segment: "word",
  bossName: "",
  bossHp: 0,
  bossMaxHp: 1,
};

const BOSS_NAMES = ["PRISM WARDEN", "INK COLOSSUS", "VOID ARCHIVIST"];
const GOOD_COLORS = ["#36d9ff", "#ffd24a", "#ff9ad5"];

export default function LexiBlasterPage() {
  return (
    <Suspense fallback={null}>
      <LexiBlaster />
    </Suspense>
  );
}

function LexiBlaster() {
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
  const best = bestScore(scores, "cannon", lang);
  const pool = useMemo(
    () => entriesForLang(lang).filter((entry) => progress[entry.id] && isActiveLearningWord(progress[entry.id])),
    [lang, progress]
  );

  const [phase, setPhase] = useState<ScreenPhase>("menu");
  const [runKey, setRunKey] = useState(0);
  const [target, setTarget] = useState<VocabEntry | null>(null);
  const [hud, setHud] = useState<HudState>(EMPTY_HUD);
  const [result, setResult] = useState<RunResult | null>(null);
  const challenge = useLevelChallenge("cannon");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  const startRun = useCallback(() => {
    if (pool.length < 2) return;
    sfx.tick();
    setResult(null);
    setChResult(null);
    setHud(EMPTY_HUD);
    setTarget(null);
    setRunKey((key) => key + 1);
    setPhase("run");
  }, [pool.length]);

  /* map challenge: hitting the 3★ score ends the run in triumph */
  useEffect(() => {
    if (phase === "run" && challenge.active && challenge.shouldEnd(hud.score)) {
      sfx.fanfare();
      engineRef.current?.endRun();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hud.score, phase, challenge.active]);

  useEffect(() => {
    if (phase !== "run" || !canvasRef.current || pool.length < 2) return;
    const canvas = canvasRef.current;
    const engine = createEngine({
      canvas,
      pool,
      reduceMotion: Boolean(reduceMotion),
      onTarget: setTarget,
      onHud: setHud,
      onOver: (nextResult) => {
        setResult(nextResult);
        setPhase("over");
        recordScore({
          game: "cannon",
          lang,
          score: nextResult.score,
          detail: `${nextResult.kills} blasted · ${nextResult.correct}/${nextResult.correct + nextResult.wrong || 0} gates · sector ${nextResult.sector}`,
          at: Date.now(),
        });
        if (challenge.active) setChResult(challenge.finish(nextResult.score));
      },
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, runKey, pool, reduceMotion, recordScore, lang]);

  const quitRun = () => {
    engineRef.current?.destroy();
    setPhase("menu");
  };

  const aimAt = (clientX: number, rect: DOMRect) => {
    engineRef.current?.setAim((clientX - rect.left) / rect.width);
  };

  if (!ready || !unlock.unlocked) return null;

  const prompt = target ? displayWord(target, scriptPref) : "";
  const promptCjk = target ? displayUsesCjk(target, scriptPref) : false;

  return (
    <AppShell accentClass={meta.accentClass} tabs={phase !== "run"} scriptLang={phase === "run" ? undefined : lang}>
      {phase === "menu" && (
        <div className="flex min-h-[72dvh] flex-col items-center justify-center py-8 text-center">
          <BlasterMark />
          <p className="display mt-5 text-[10px] tracking-[0.25em] text-brand-c">NEW ARCADE PROTOCOL</p>
          <h1 className="display mt-2 text-3xl text-brand-a">LEXI BLASTER</h1>
          <p className="mt-4 max-w-sm text-base leading-relaxed text-ink-dim">
            Lead your Pip squad across the bridge. Auto-fire through enemy crowds and break the correct word gate to
            multiply your army—three words, then a giant commander. The run ends when your last shield breaks.
          </p>
          <div className="mt-5 grid w-full max-w-sm grid-cols-3 gap-2 text-left">
            <BriefingCard top="15 SEC" bottom="per word" color="var(--brand-a)" />
            <BriefingCard top="3 WORDS" bottom="per sector" color="var(--brand-b)" />
            <BriefingCard top="∞ BOSSES" bottom="until defeat" color="var(--brand-c)" />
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
              <p className="mt-2 text-sm text-ink-dim">Collect another {meta.name} word before powering the cannon.</p>
              <Link href={`/learn/${lang}`} className="mt-4 block">
                <GlowButton full>COLLECT A WORD</GlowButton>
              </Link>
            </div>
          ) : (
            <div className="mt-7 flex w-full max-w-sm flex-col gap-4">
              <GlowButton size="lg" full onClick={startRun}>
                ▶ POWER THE CANNON
              </GlowButton>
              <p className="text-xs text-ink-faint">Drag or use ← → · firing is automatic</p>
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
            <button
              type="button"
              aria-label="Quit run"
              onClick={quitRun}
              className="glass pressable display h-10 w-11 text-xs text-ink-faint"
            >
              ✕
            </button>
            <div className="min-w-0 flex-1 text-center">
              {hud.segment === "word" ? (
                <>
                  <p className="display text-[9px] tracking-[0.18em] text-brand-b">
                    WORD {hud.wordNumber}/{WORDS_PER_SECTOR} · {hud.seconds}S
                  </p>
                  <p
                    key={target?.id}
                    className={`score-bump mt-0.5 truncate text-2xl font-black text-brand-a ${promptCjk ? `font-${lang}` : "display"}`}
                  >
                    {prompt || "GET READY"}
                  </p>
                  <p className="display text-[8px] tracking-[0.16em] text-ink-faint">
                    READ THE WORD · STEER · BREAK ITS TRANSLATION
                  </p>
                </>
              ) : (
                <>
                  <p className="display text-[9px] tracking-[0.18em] text-bad">SECTOR {hud.sector} BOSS</p>
                  <p className="display mt-0.5 truncate text-lg text-brand-b">{hud.bossName || "INCOMING"}</p>
                  <div className="mx-auto mt-1 h-2 max-w-56 border-2 border-[var(--outline)] bg-void">
                    <div
                      className="h-full bg-bad transition-[width] duration-100"
                      style={{ width: `${Math.max(0, (hud.bossHp / hud.bossMaxHp) * 100)}%` }}
                    />
                  </div>
                </>
              )}
            </div>
            <div className="glass display flex h-10 min-w-20 items-center justify-center px-2 text-[10px] text-brand-b">
              {hud.score.toLocaleString()}
            </div>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={hud.score} />}

          <div className="relative min-h-0 flex-1 overflow-hidden border-[3px] border-[var(--outline)] bg-[#0d0820] shadow-[0_6px_0_var(--outline)]">
            <canvas
              ref={canvasRef}
              aria-label="Lexi Blaster bridge. Drag left and right to steer the automatic word squad."
              className="block h-[calc(100dvh-164px)] min-h-[500px] max-h-[760px] w-full touch-none select-none"
              onPointerDown={(event) => {
                draggingRef.current = true;
                event.currentTarget.setPointerCapture(event.pointerId);
                aimAt(event.clientX, event.currentTarget.getBoundingClientRect());
              }}
              onPointerMove={(event) => {
                if (draggingRef.current) aimAt(event.clientX, event.currentTarget.getBoundingClientRect());
              }}
              onPointerUp={() => {
                draggingRef.current = false;
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
              }}
            />
            <div className="pointer-events-none absolute inset-x-2 top-2 flex justify-between gap-2">
              <HudChip label="PIP ARMY" value={hud.army.toString()} color="var(--brand-c)" />
              <HudChip label="XP" value={hud.xp.toString()} color="var(--brand-b)" />
              <HudChip label="CANNON" value={`LV.${hud.weapon}`} color="var(--brand-a)" />
              <HudChip label="SHIELD" value={"◆".repeat(hud.shields) || "EMPTY"} color="var(--block-blue)" />
            </div>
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
            <BlasterMark defeated={chResult.stars === 0} />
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
              <BlasterMark defeated />
              <span className="pop-text absolute -right-7 -top-2 rotate-6 text-sm">SYSTEM DOWN</span>
            </div>
            <p className="display mt-6 text-[10px] tracking-[0.2em] text-ink-faint">FINAL SCORE</p>
            <p className="display score-bump mt-1 text-4xl text-brand-b">{result.score.toLocaleString()}</p>
            <div className="mt-6 grid w-full max-w-sm grid-cols-2 gap-3 text-left">
              <ResultStat label="SECTOR REACHED" value={result.sector.toString()} />
              <ResultStat label="ENEMIES BLASTED" value={result.kills.toString()} />
              <ResultStat label="GATES CORRECT" value={result.correct.toString()} good />
              <ResultStat label="GATES MISSED" value={result.wrong.toString()} />
            </div>
            <p className="display mt-4 text-[10px] text-brand-c">+{result.xp} RUN XP COLLECTED</p>
            <div className="mt-8 flex w-full max-w-sm flex-col gap-4">
              <GlowButton size="lg" full onClick={startRun}>
                ▶ REBOOT RUN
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

function HudChip({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="border-2 border-[var(--outline)] bg-[rgba(21,13,40,0.88)] px-2 py-1 text-center shadow-[0_3px_0_var(--outline)]">
      <p className="display text-[7px] text-ink-faint">{label}</p>
      <p className="display mt-0.5 text-[10px]" style={{ color }}>
        {value}
      </p>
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

function BlasterMark({ defeated = false }: { defeated?: boolean }) {
  return (
    <svg viewBox="0 0 180 150" width="180" height="150" role="img" aria-label="Lexi Cannon and Pip squad">
      <defs>
        <linearGradient id="blaster-body" x1="0" x2="1">
          <stop stopColor={defeated ? "#6f6684" : "#ff6bc1"} />
          <stop offset="1" stopColor={defeated ? "#453c5b" : "#c39bff"} />
        </linearGradient>
        <filter id="blaster-glow">
          <feGaussianBlur stdDeviation="4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {!defeated && <path d="M90 5 96 20 112 22 100 33 103 49 90 41 77 49 80 33 68 22 84 20Z" fill="#ffd24a" filter="url(#blaster-glow)" />}
      <g stroke="#0a0518" strokeWidth="5" strokeLinejoin="miter">
        <path d="M58 99h64l13 32H45Z" fill="#241a4a" />
        <path d="M73 74h34l12 30H61Z" fill="url(#blaster-body)" />
        <path d="M83 23h14v59H83Z" fill={defeated ? "#554c69" : "#7ce8c3"} transform={defeated ? "rotate(18 90 82)" : undefined} />
        <path d="M66 103h48v29H66Z" fill={defeated ? "#6f6684" : "#7cb8ff"} />
      </g>
      {[44, 64, 116, 136].map((x, index) => (
        <g key={x} transform={`translate(${x} ${116 - (index % 2) * 8})`} stroke="#0a0518" strokeWidth="3">
          <path d="M-9 3V-7L-4-16 0-10 4-16 9-7V3Z" fill={defeated ? "#6f6684" : index % 2 ? "#ff9ad5" : "#7ce8c3"} />
          <rect x="-8" y="3" width="16" height="16" fill={defeated ? "#453c5b" : "#c39bff"} />
          <circle cx="-3" cy="-3" r="1.5" fill="#0a0518" stroke="none" />
          <circle cx="3" cy="-3" r="1.5" fill="#0a0518" stroke="none" />
        </g>
      ))}
    </svg>
  );
}

function createEngine({
  canvas,
  pool,
  reduceMotion,
  onTarget,
  onHud,
  onOver,
}: {
  canvas: HTMLCanvasElement;
  pool: VocabEntry[];
  reduceMotion: boolean;
  onTarget: (target: VocabEntry | null) => void;
  onHud: (hud: HudState) => void;
  onOver: (result: RunResult) => void;
}): Engine {
  const context = canvas.getContext("2d");
  if (!context) return { destroy: () => undefined, setAim: () => undefined, endRun: () => undefined };

  const firstTarget = pool[Math.floor(Math.random() * pool.length)];
  const sim: Simulation = {
    w: 1,
    h: 1,
    dpr: 1,
    now: 0,
    playerX: 0,
    aimX: 0,
    army: STARTING_ARMY,
    shields: STARTING_SHIELDS,
    score: 0,
    xp: 0,
    weapon: 1,
    sector: 1,
    wordIndex: 0,
    target: firstTarget,
    previousTargetId: firstTarget.id,
    segment: "word",
    segmentTime: 0,
    spawnTimer: 0.5,
    fireTimer: 0,
    hudTimer: 0,
    gateSpawned: [false, false, false],
    wordPodSpawned: false,
    gateRow: 1,
    streak: 0,
    kills: 0,
    correct: 0,
    wrong: 0,
    recoil: 0,
    shake: 0,
    flash: 0,
    roadScroll: 0,
    transitionText: "",
    nextId: 1,
    entities: [],
    bullets: [],
    enemyBullets: [],
    particles: [],
    floaters: [],
    boss: null,
    answerEcho: null,
    ended: false,
  };

  let raf = 0;
  let last = performance.now();
  let stopped = false;
  const keys = new Set<string>();

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    sim.dpr = Math.min(2, window.devicePixelRatio || 1);
    sim.w = Math.max(280, rect.width);
    sim.h = Math.max(480, rect.height);
    canvas.width = Math.round(sim.w * sim.dpr);
    canvas.height = Math.round(sim.h * sim.dpr);
    context.setTransform(sim.dpr, 0, 0, sim.dpr, 0, 0);
    if (!sim.playerX) {
      sim.playerX = sim.w / 2;
      sim.aimX = sim.w / 2;
    }
  };

  resize();
  onTarget(firstTarget);
  pushHud(sim, onHud);

  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  const onKeyDown = (event: KeyboardEvent) => {
    if (["ArrowLeft", "ArrowRight", "a", "d", "A", "D"].includes(event.key)) {
      event.preventDefault();
      keys.add(event.key.toLowerCase());
    }
  };
  const onKeyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  const finish = (victory = false) => {
    if (sim.ended) return;
    sim.ended = true;
    if (!victory) sfx.collapse();
    onOver({
      score: Math.round(sim.score),
      xp: sim.xp,
      kills: sim.kills,
      correct: sim.correct,
      wrong: sim.wrong,
      sector: sim.sector,
    });
  };

  const frame = (time: number) => {
    if (stopped || sim.ended) return;
    const dt = Math.min(0.034, Math.max(0.001, (time - last) / 1000));
    last = time;
    sim.now = time / 1000;
    updateSimulation(sim, dt, pool, onTarget, finish, reduceMotion);
    drawSimulation(context, sim, reduceMotion);
    sim.hudTimer += dt;
    if (sim.hudTimer >= 0.08) {
      sim.hudTimer = 0;
      pushHud(sim, onHud);
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    setAim: (ratio) => {
      sim.aimX = Math.max(sim.w * 0.1, Math.min(sim.w * 0.9, ratio * sim.w));
    },
    endRun: () => finish(true),
    destroy: () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    },
  };

  function updateSimulation(
    state: Simulation,
    dt: number,
    words: VocabEntry[],
    targetChanged: (target: VocabEntry | null) => void,
    gameOver: () => void,
    motionReduced: boolean
  ) {
    const horizontal = (keys.has("arrowright") || keys.has("d") ? 1 : 0) - (keys.has("arrowleft") || keys.has("a") ? 1 : 0);
    if (horizontal) state.aimX += horizontal * state.w * dt * 0.7;
    state.aimX = Math.max(state.w * 0.1, Math.min(state.w * 0.9, state.aimX));
    state.playerX += (state.aimX - state.playerX) * Math.min(1, dt * 12);
    state.roadScroll = (state.roadScroll + dt * (130 + state.sector * 5)) % 90;
    state.recoil = Math.max(0, state.recoil - dt * 7);
    state.shake = Math.max(0, state.shake - dt * 5);
    state.flash = Math.max(0, state.flash - dt * 4);

    if (state.segment === "word") updateWordSegment(state, dt, words, targetChanged);
    if (state.segment === "boss") updateBossSegment(state, dt);
    if (state.segment === "transition") {
      state.segmentTime += dt;
      if (state.segmentTime >= 1.65) beginNextSector(state, words, targetChanged);
    }

    firePlayer(state, dt);
    updateBullets(state, dt);
    updateEntities(state, dt, gameOver);
    updateEnemyBullets(state, dt, gameOver);
    updateEffects(state, dt, motionReduced);

    if (state.shields <= 0) gameOver();
  }
}

function pushHud(sim: Simulation, onHud: (hud: HudState) => void) {
  onHud({
    army: sim.army,
    shields: sim.shields,
    score: Math.round(sim.score),
    xp: sim.xp,
    weapon: sim.weapon,
    sector: sim.sector,
    wordNumber: sim.wordIndex + 1,
    seconds: Math.max(0, Math.ceil(WORD_SECONDS - sim.segmentTime)),
    segment: sim.segment,
    bossName: sim.boss?.name ?? "",
    bossHp: sim.boss?.hp ?? 0,
    bossMaxHp: sim.boss?.maxHp ?? 1,
  });
}

function updateWordSegment(
  sim: Simulation,
  dt: number,
  pool: VocabEntry[],
  onTarget: (target: VocabEntry | null) => void
) {
  sim.segmentTime += dt;
  sim.spawnTimer -= dt;
  if (sim.spawnTimer <= 0) {
    const nearGate = GATE_TIMES.some((time) => Math.abs(sim.segmentTime - time) < 0.72);
    if (!nearGate) spawnEnemyRow(sim, false);
    sim.spawnTimer = Math.max(0.86, 1.75 - sim.sector * 0.07) + Math.random() * 0.35;
  }

  GATE_TIMES.forEach((time, index) => {
    if (!sim.gateSpawned[index] && sim.segmentTime >= time) {
      sim.gateSpawned[index] = true;
      spawnGateRow(sim, pool);
      sfx.tick();
    }
  });

  if (!sim.wordPodSpawned && sim.segmentTime >= 2.55) {
    sim.wordPodSpawned = true;
    spawnRunnerPods(sim);
  }

  if (sim.segmentTime < WORD_SECONDS) return;
  sim.entities = sim.entities.filter((entity) => entity.kind !== "gate");
  if (sim.wordIndex < WORDS_PER_SECTOR - 1) {
    sim.wordIndex += 1;
    sim.segmentTime = 0;
    sim.gateSpawned = [false, false, false];
    sim.wordPodSpawned = false;
    sim.spawnTimer = 0.6;
    chooseNextTarget(sim, pool, onTarget);
    addFloater(sim, sim.w / 2, sim.h * 0.34, `WORD ${sim.wordIndex + 1}`, "#ffd24a", true);
  } else {
    startBoss(sim, onTarget);
  }
}

function chooseNextTarget(sim: Simulation, pool: VocabEntry[], onTarget: (target: VocabEntry | null) => void) {
  const choices = pool.filter((entry) => entry.id !== sim.previousTargetId);
  const next = choices[Math.floor(Math.random() * choices.length)] ?? pool[0];
  sim.target = next;
  sim.previousTargetId = next.id;
  onTarget(next);
  sfx.tick();
}

function spawnEnemyRow(sim: Simulation, bossMinions: boolean) {
  const difficulty = sim.sector + (bossMinions ? 2 : 0);
  const count = Math.min(8, 3 + Math.floor(difficulty / 2) + (Math.random() > 0.45 ? 2 : 0));
  const positions = shuffled([0.14, 0.25, 0.36, 0.5, 0.64, 0.75, 0.86, 0.43]).slice(0, count);
  const playerDps = estimatePlayerDps(sim);
  for (const ratio of positions) {
    const variant = Math.min(2, Math.floor(Math.random() * (1 + difficulty / 3))) as 0 | 1 | 2;
    const hp = Math.ceil(Math.max(5 + sim.sector * 2 + variant * 7, playerDps * (0.42 + variant * 0.28)));
    sim.entities.push({
      id: sim.nextId++,
      kind: "enemy",
      variant,
      x: sim.w * ratio,
      originX: sim.w * ratio,
      y: bossMinions ? sim.h * 0.24 : sim.h * 0.14,
      hp,
      maxHp: hp,
      speed: 62 + sim.sector * 6 + variant * 5,
      damage: 3 + sim.sector * 2 + variant * 3,
      sway: Math.random() * Math.PI * 2,
    });
  }
}

function spawnGateRow(sim: Simulation, pool: VocabEntry[]) {
  const optionCount = Math.min(3, pool.length);
  const distractors = shuffled(pool.filter((entry) => entry.id !== sim.target.id)).slice(0, optionCount - 1);
  const options = shuffled([sim.target, ...distractors]);
  const rowId = sim.gateRow++;
  const positions = optionCount === 2 ? [0.34, 0.66] : [0.2, 0.5, 0.8];
  const hp = Math.ceil(estimatePlayerDps(sim) * (GATE_HOLD_SECONDS + Math.min(0.7, sim.sector * 0.04)));
  const startY = sim.h * 0.18;
  const playerY = sim.h - 126;
  const speed = Math.max(62, (playerY - startY) / GATE_TRAVEL_SECONDS);
  options.forEach((entry, index) => {
    sim.entities.push({
      id: sim.nextId++,
      kind: "gate",
      rowId,
      label: entry.meaning,
      correct: entry.id === sim.target.id,
      x: sim.w * positions[index],
      y: startY,
      hp,
      maxHp: hp,
      speed,
      disabled: false,
      hitPulse: 0,
    });
  });
}

function spawnRunnerPods(sim: Simulation) {
  const modifiers: PodEntity["modifier"][] = sim.weapon < 3 ? ["RAPID", "+10"] : ["+10", "×2"];
  const hp = Math.max(4, Math.ceil(estimatePlayerDps(sim) * 0.72));
  [0.27, 0.73].forEach((ratio, index) => {
    sim.entities.push({
      id: sim.nextId++,
      kind: "pod",
      modifier: modifiers[(sim.wordIndex + index) % modifiers.length],
      x: sim.w * ratio,
      y: sim.h * 0.14,
      hp,
      maxHp: hp,
      speed: 72 + sim.sector * 3,
    });
  });
}

function playerFireProfile(sim: Simulation) {
  const interval = Math.max(0.075, 0.23 - sim.weapon * 0.018 - Math.min(55, sim.army) * 0.0016);
  const count = Math.min(7, 1 + Math.floor(sim.army / 8) + Math.floor((sim.weapon - 1) / 2));
  const damage = 1 + (sim.weapon - 1) * 0.28;
  return { interval, count, damage };
}

function estimatePlayerDps(sim: Simulation) {
  const profile = playerFireProfile(sim);
  return (profile.count * profile.damage) / profile.interval;
}

function firePlayer(sim: Simulation, dt: number) {
  if (sim.segment === "transition") return;
  sim.fireTimer -= dt;
  if (sim.fireTimer > 0) return;
  const profile = playerFireProfile(sim);
  sim.fireTimer = profile.interval;
  sim.recoil = 1;
  for (let index = 0; index < profile.count; index++) {
    const centered = index - (profile.count - 1) / 2;
    sim.bullets.push({
      x: sim.playerX + centered * 8,
      y: sim.h - 104,
      vx: centered * 13,
      vy: -500 - sim.weapon * 18,
      damage: profile.damage,
    });
  }
}

function updateBullets(sim: Simulation, dt: number) {
  for (const bullet of sim.bullets) {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    if (bullet.y < 40) bullet.dead = true;
    if (bullet.dead) continue;

    let hit: Entity | undefined;
    let hitDistance = Number.POSITIVE_INFINITY;
    for (const entity of sim.entities) {
      if (entity.dead || entity.kind === "xp" || (entity.kind === "gate" && entity.disabled)) continue;
      const radiusX = entity.kind === "gate" ? sim.w * 0.12 : entity.kind === "pod" ? 34 : 18 + entity.variant * 4;
      const radiusY = entity.kind === "gate" ? 42 : entity.kind === "pod" ? 43 : 24 + entity.variant * 4;
      const dx = Math.abs(entity.x - bullet.x);
      const dy = Math.abs(entity.y - bullet.y);
      if (dx <= radiusX && dy <= radiusY && dy < hitDistance) {
        hit = entity;
        hitDistance = dy;
      }
    }
    if (hit) {
      bullet.dead = true;
      hit.hp -= bullet.damage;
      if (hit.kind === "gate") hit.hitPulse = 0.11;
      burst(sim, bullet.x, bullet.y, hit.kind === "gate" ? "#c39bff" : "#ffd24a", 3);
      if (hit.hp <= 0) destroyEntity(sim, hit);
      continue;
    }

    const boss = sim.boss;
    if (boss && bullet.y >= boss.y - 96 && bullet.y <= boss.y + 76 && Math.abs(bullet.x - boss.x) <= 62) {
      bullet.dead = true;
      boss.hp -= bullet.damage;
      boss.hitFlash = 0.1;
      burst(sim, bullet.x, bullet.y, "#ff6bc1", 3);
      if (boss.hp <= 0) defeatBoss(sim);
    }
  }
  sim.bullets = sim.bullets.filter((bullet) => !bullet.dead);
}

function destroyEntity(sim: Simulation, entity: Entity) {
  if (entity.dead) return;
  entity.dead = true;
  if (entity.kind === "enemy") {
    sim.kills += 1;
    sim.score += 12 * sim.sector * (entity.variant + 1);
    addFloater(sim, entity.x, entity.y - 18, `-${Math.ceil(entity.maxHp)}`, "#ffffff", entity.variant === 2);
    sim.entities.push({
      id: sim.nextId++,
      kind: "xp",
      x: entity.x,
      y: entity.y,
      hp: 1,
      maxHp: 1,
      speed: 100,
      value: 1 + entity.variant,
    });
    burst(sim, entity.x, entity.y, entity.variant === 2 ? "#ff5d5d" : "#7ce8c3", 11 + entity.variant * 3);
    if (entity.variant === 2) sfx.pop();
  } else if (entity.kind === "gate") {
    resolveGate(sim, entity);
  } else if (entity.kind === "pod") {
    applyPod(sim, entity);
  }
}

function resolveGate(sim: Simulation, gate: GateEntity) {
  sim.entities.forEach((entity) => {
    if (entity.kind === "gate" && entity.rowId === gate.rowId && entity.id !== gate.id) {
      entity.disabled = true;
      entity.hitPulse = 0;
    }
  });
  if (gate.correct) {
    const roll = Math.random();
    let label = "+10";
    if (roll < 0.48) {
      const amount = 10 + Math.min(20, (sim.sector - 1) * 2);
      sim.army = Math.min(MAX_ARMY, sim.army + amount);
      label = `+${amount}`;
    } else if (roll < 0.8) {
      sim.army = Math.min(MAX_ARMY, Math.max(2, sim.army * 2));
      label = "×2";
    } else if (roll < 0.97) {
      sim.army = Math.min(MAX_ARMY, Math.max(3, sim.army * 3));
      label = "×3";
    } else {
      sim.army = Math.min(MAX_ARMY, Math.max(10, sim.army * 10));
      label = "×10 JACKPOT";
    }
    sim.correct += 1;
    sim.streak += 1;
    sim.xp += 8;
    sim.score += 120 * sim.sector * Math.max(1, sim.streak);
    if (sim.streak % 3 === 0) sim.weapon = Math.min(7, sim.weapon + 1);
    addFloater(sim, gate.x, gate.y, `${label}  CORRECT!`, "#7ce8c3", true);
    sim.answerEcho = {
      prompt: sim.target.headword,
      answer: gate.label,
      modifier: label,
      correct: true,
      life: 1.75,
    };
    burst(sim, gate.x, gate.y, "#7ce8c3", 24);
    sfx.correct();
    if (label.includes("×")) sfx.levelUp();
  } else {
    const divide = Math.random() > 0.48;
    const amount = 10 + Math.min(30, sim.sector * 2);
    if (divide) sim.army = Math.max(0, Math.floor(sim.army / 2));
    else sim.army = Math.max(0, sim.army - amount);
    sim.wrong += 1;
    sim.streak = 0;
    sim.shake = 1;
    sim.flash = 1;
    addFloater(sim, gate.x, gate.y, divide ? "÷2  WRONG" : `−${amount}  WRONG`, "#ff5d5d", true);
    sim.answerEcho = {
      prompt: sim.target.headword,
      answer: gate.label,
      modifier: divide ? "÷2" : `−${amount}`,
      correct: false,
      life: 1.75,
    };
    burst(sim, gate.x, gate.y, "#ff5d5d", 20);
    sfx.wrong();
  }
}

function applyPod(sim: Simulation, pod: PodEntity) {
  if (pod.modifier === "+10") sim.army = Math.min(MAX_ARMY, sim.army + 10 + sim.sector * 2);
  if (pod.modifier === "×2") sim.army = Math.min(MAX_ARMY, Math.max(2, sim.army * 2));
  if (pod.modifier === "RAPID") sim.weapon = Math.min(7, sim.weapon + 1);
  sim.score += 75 * sim.sector;
  addFloater(sim, pod.x, pod.y, pod.modifier, "#ffd24a", true);
  burst(sim, pod.x, pod.y, "#ffd24a", 18);
  sfx.levelUp();
}

function updateEntities(sim: Simulation, dt: number, gameOver: () => void) {
  const playerY = sim.h - 92;
  for (const entity of sim.entities) {
    if (entity.dead) continue;
    if (entity.kind === "gate") entity.hitPulse = Math.max(0, entity.hitPulse - dt);
    entity.y += entity.speed * dt;
    if (entity.kind === "enemy") {
      entity.sway += dt * (1.5 + entity.variant * 0.25);
      entity.x = entity.originX + Math.sin(entity.sway) * (9 + entity.variant * 4);
      if (entity.y >= playerY - 18) {
        entity.dead = true;
        hurtPlayer(sim, entity.damage, entity.x);
      }
    } else if (entity.kind === "gate" && entity.y >= playerY - 34) {
      if (entity.disabled) {
        entity.dead = true;
        continue;
      }
      const row = sim.entities.filter(
        (candidate): candidate is GateEntity =>
          candidate.kind === "gate" && candidate.rowId === entity.rowId && !candidate.dead && !candidate.disabled
      );
      const closest = row.sort((a, b) => Math.abs(a.x - sim.playerX) - Math.abs(b.x - sim.playerX))[0];
      if (closest) missGateRow(sim, closest);
    } else if (entity.kind === "xp") {
      const near = entity.y > sim.h * 0.57 || Math.abs(entity.x - sim.playerX) < 72;
      if (near) {
        entity.x += (sim.playerX - entity.x) * Math.min(1, dt * 7);
        entity.speed += dt * 300;
      }
      if (entity.y >= playerY) {
        entity.dead = true;
        sim.xp += entity.value;
        sim.score += entity.value * 4;
        addFloater(sim, sim.playerX, playerY - 40, `+${entity.value} XP`, "#ffd24a");
      }
    } else if (entity.kind === "pod" && entity.y > sim.h + 30) {
      entity.dead = true;
    }
    if (entity.y > sim.h + 50) entity.dead = true;
  }
  sim.entities = sim.entities.filter((entity) => !entity.dead);
  if (sim.shields <= 0) gameOver();
}

function missGateRow(sim: Simulation, closest: GateEntity) {
  sim.entities.forEach((entity) => {
    if (entity.kind === "gate" && entity.rowId === closest.rowId) entity.dead = true;
  });
  const penalty = 10 + Math.min(30, sim.sector * 2);
  sim.army = Math.max(0, sim.army - penalty);
  sim.wrong += 1;
  sim.streak = 0;
  sim.shake = 1;
  sim.flash = 1;
  sim.answerEcho = {
    prompt: sim.target.headword,
    answer: "GATE NOT BROKEN",
    modifier: `−${penalty}`,
    correct: false,
    life: 1.75,
  };
  addFloater(sim, closest.x, closest.y, `TOO SLOW  −${penalty}`, "#ff5d5d", true);
  burst(sim, closest.x, closest.y, "#ff5d5d", 22);
  sfx.wrong();
}

function hurtPlayer(sim: Simulation, amount: number, x = sim.playerX) {
  sim.shake = 1;
  sim.flash = 1;
  if (sim.army > 0) {
    const lost = Math.min(sim.army, Math.max(1, Math.round(amount)));
    sim.army -= lost;
    addFloater(sim, x, sim.h - 135, `−${lost} PIPS`, "#ff5d5d", true);
  } else {
    sim.shields -= 1;
    addFloater(sim, x, sim.h - 135, "SHIELD BROKEN", "#ff5d5d", true);
  }
  burst(sim, x, sim.h - 95, "#ff5d5d", 18);
  sfx.wrong();
}

function startBoss(sim: Simulation, onTarget: (target: VocabEntry | null) => void) {
  sim.segment = "boss";
  sim.segmentTime = 0;
  sim.entities = sim.entities.filter((entity) => entity.kind === "xp");
  sim.enemyBullets = [];
  sim.wordIndex = WORDS_PER_SECTOR - 1;
  const maxHp = 105 + sim.sector * 82 + Math.min(250, sim.army * 0.8);
  sim.boss = {
    name: BOSS_NAMES[(sim.sector - 1) % BOSS_NAMES.length],
    style: (sim.sector - 1) % BOSS_NAMES.length,
    x: sim.w / 2,
    y: sim.h * 0.2,
    hp: maxHp,
    maxHp,
    age: 0,
    fireTimer: 1.2,
    minionTimer: 1.8,
    podTimer: 3.5,
    hitFlash: 0,
  };
  onTarget(null);
  addFloater(sim, sim.w / 2, sim.h * 0.42, "BOSS WAVE", "#ff5d5d", true);
  sim.shake = 1;
  sfx.collapse();
}

function updateBossSegment(sim: Simulation, dt: number) {
  const boss = sim.boss;
  if (!boss) return;
  sim.segmentTime += dt;
  boss.age += dt;
  boss.hitFlash = Math.max(0, boss.hitFlash - dt);
  boss.x = sim.w * (0.5 + Math.sin(boss.age * (0.72 + sim.sector * 0.02)) * 0.26);
  boss.fireTimer -= dt;
  boss.minionTimer -= dt;
  boss.podTimer -= dt;

  if (boss.fireTimer <= 0) {
    const spread = Math.min(5, 2 + Math.floor(sim.sector / 2));
    for (let index = 0; index < spread; index++) {
      const angle = spread === 1 ? 0 : (index / (spread - 1) - 0.5) * 0.75;
      const aim = (sim.playerX - boss.x) * 0.32;
      sim.enemyBullets.push({
        x: boss.x + (index - (spread - 1) / 2) * 10,
        y: boss.y + 46,
        vx: aim + angle * 100,
        vy: 155 + sim.sector * 12,
        damage: 4 + sim.sector * 2,
        enemy: true,
      });
    }
    boss.fireTimer = Math.max(0.55, 1.35 - sim.sector * 0.055);
  }
  if (boss.minionTimer <= 0) {
    spawnEnemyRow(sim, true);
    boss.minionTimer = Math.max(1.7, 3.8 - sim.sector * 0.11);
  }
  if (boss.podTimer <= 0) {
    spawnBossPods(sim);
    boss.podTimer = 7.2;
  }
}

function spawnBossPods(sim: Simulation) {
  const modifiers: PodEntity["modifier"][] = ["+10", "×2", "RAPID"];
  [0.18, 0.82].forEach((ratio, index) => {
    const modifier = modifiers[(sim.sector + index + Math.floor(Math.random() * 2)) % modifiers.length];
    const hp = 6 + sim.sector * 1.4;
    sim.entities.push({
      id: sim.nextId++,
      kind: "pod",
      modifier,
      x: sim.w * ratio,
      y: sim.h * 0.25,
      hp,
      maxHp: hp,
      speed: 48 + sim.sector * 2,
    });
  });
}

function updateEnemyBullets(sim: Simulation, dt: number, gameOver: () => void) {
  const playerY = sim.h - 92;
  for (const bullet of sim.enemyBullets) {
    bullet.x += bullet.vx * dt;
    bullet.y += bullet.vy * dt;
    if (Math.abs(bullet.x - sim.playerX) < 27 && Math.abs(bullet.y - playerY) < 30) {
      bullet.dead = true;
      hurtPlayer(sim, bullet.damage, bullet.x);
    }
    if (bullet.y > sim.h + 30 || bullet.x < -30 || bullet.x > sim.w + 30) bullet.dead = true;
  }
  sim.enemyBullets = sim.enemyBullets.filter((bullet) => !bullet.dead);
  if (sim.shields <= 0) gameOver();
}

function defeatBoss(sim: Simulation) {
  const boss = sim.boss;
  if (!boss) return;
  sim.score += 750 * sim.sector;
  sim.xp += 25 * sim.sector;
  sim.weapon = Math.min(7, sim.weapon + 1);
  sim.army = Math.min(MAX_ARMY, sim.army + 15 + sim.sector * 3);
  burst(sim, boss.x, boss.y, GOOD_COLORS[(sim.sector - 1) % GOOD_COLORS.length], 70);
  addFloater(sim, boss.x, boss.y + 30, `BOSS DOWN  +${750 * sim.sector}`, "#ffd24a", true);
  sim.boss = null;
  sim.entities = sim.entities.filter((entity) => entity.kind === "xp");
  sim.enemyBullets = [];
  sim.segment = "transition";
  sim.segmentTime = 0;
  sim.transitionText = `SECTOR ${sim.sector + 1}`;
  sim.shake = 1;
  sfx.fanfare();
}

function beginNextSector(sim: Simulation, pool: VocabEntry[], onTarget: (target: VocabEntry | null) => void) {
  sim.sector += 1;
  sim.wordIndex = 0;
  sim.segment = "word";
  sim.segmentTime = 0;
  sim.spawnTimer = 0.55;
  sim.gateSpawned = [false, false, false];
  sim.wordPodSpawned = false;
  sim.transitionText = "";
  chooseNextTarget(sim, pool, onTarget);
}

function updateEffects(sim: Simulation, dt: number, reduceMotion: boolean) {
  for (const particle of sim.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 90 * dt;
    particle.life -= dt * (reduceMotion ? 3 : 1);
  }
  for (const floater of sim.floaters) {
    floater.y -= dt * (floater.big ? 34 : 22);
    floater.life -= dt * (reduceMotion ? 3 : 1);
  }
  sim.particles = sim.particles.filter((particle) => particle.life > 0);
  sim.floaters = sim.floaters.filter((floater) => floater.life > 0);
  if (sim.answerEcho) {
    sim.answerEcho.life -= dt * (reduceMotion ? 2.2 : 1);
    if (sim.answerEcho.life <= 0) sim.answerEcho = null;
  }
}

function burst(sim: Simulation, x: number, y: number, color: string, count: number) {
  for (let index = 0; index < count; index++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 35 + Math.random() * 125;
    sim.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 0.3 + Math.random() * 0.5,
      color,
      size: 2 + Math.random() * 4,
    });
  }
}

function addFloater(sim: Simulation, x: number, y: number, text: string, color: string, big = false) {
  sim.floaters.push({ x, y, text, color, life: big ? 1.35 : 0.85, big });
}

function drawSimulation(ctx: CanvasRenderingContext2D, sim: Simulation, reduceMotion: boolean) {
  ctx.save();
  const shakeX = reduceMotion ? 0 : (Math.random() - 0.5) * sim.shake * 9;
  const shakeY = reduceMotion ? 0 : (Math.random() - 0.5) * sim.shake * 7;
  ctx.translate(shakeX, shakeY);
  drawWorld(ctx, sim);
  drawBoss(ctx, sim);
  drawEntities(ctx, sim);
  drawBullets(ctx, sim);
  drawPlayer(ctx, sim);
  drawEffects(ctx, sim);
  drawAnswerEcho(ctx, sim);
  if (sim.segment === "transition") drawTransition(ctx, sim);
  ctx.restore();
  if (sim.flash > 0) {
    ctx.fillStyle = `rgba(255, 60, 90, ${sim.flash * 0.17})`;
    ctx.fillRect(0, 0, sim.w, sim.h);
  }
}

function drawWorld(ctx: CanvasRenderingContext2D, sim: Simulation) {
  const horizon = sim.h * 0.095;
  const water = ctx.createLinearGradient(0, 0, 0, sim.h);
  water.addColorStop(0, "#8cdbea");
  water.addColorStop(0.3, "#3aa6bc");
  water.addColorStop(1, "#17687e");
  ctx.fillStyle = water;
  ctx.fillRect(0, 0, sim.w, sim.h);

  const sky = ctx.createLinearGradient(0, 0, 0, horizon * 1.7);
  sky.addColorStop(0, "#c9f3ff");
  sky.addColorStop(1, "#77cadc");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, sim.w, horizon * 1.55);

  ctx.globalAlpha = 0.34;
  for (let index = 0; index < 7; index++) {
    const x = ((index * 131 + 22) % (sim.w + 120)) - 60;
    const y = 26 + (index % 3) * 24;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(x, y, 31, 8, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 18, y - 5, 18, 10, 0, 0, Math.PI * 2);
    ctx.ellipse(x - 17, y - 3, 15, 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = "rgba(18,71,91,0.35)";
  for (let index = 0; index < 18; index++) {
    const buildingWidth = 14 + (index % 3) * 7;
    const buildingHeight = 12 + ((index * 17) % 36);
    const x = (index / 17) * sim.w - buildingWidth / 2;
    ctx.fillRect(x, horizon - buildingHeight + 7, buildingWidth, buildingHeight);
  }

  ctx.fillStyle = "rgba(7,31,43,0.3)";
  ctx.beginPath();
  ctx.moveTo(sim.w * 0.37, horizon + 7);
  ctx.lineTo(sim.w * 1.06, sim.h);
  ctx.lineTo(sim.w * -0.06, sim.h);
  ctx.lineTo(sim.w * 0.63, horizon + 7);
  ctx.closePath();
  ctx.fill();

  const roadPath = () => {
    ctx.beginPath();
    ctx.moveTo(sim.w * 0.395, horizon);
    ctx.lineTo(sim.w * 0.985, sim.h);
    ctx.lineTo(sim.w * 0.015, sim.h);
    ctx.lineTo(sim.w * 0.605, horizon);
    ctx.closePath();
  };
  roadPath();
  const road = ctx.createLinearGradient(0, horizon, 0, sim.h);
  road.addColorStop(0, "#d9dde1");
  road.addColorStop(0.55, "#bfc4ca");
  road.addColorStop(1, "#a8adb4");
  ctx.fillStyle = road;
  ctx.fill();
  ctx.strokeStyle = "#6f242b";
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.save();
  roadPath();
  ctx.clip();
  const dashOffset = (sim.roadScroll / 90) * 0.12;
  for (let index = 0; index < 13; index++) {
    const raw = (index / 12 + dashOffset) % 1;
    const p = raw * raw;
    const y = horizon + p * (sim.h - horizon);
    const dashW = 2 + p * 8;
    const dashH = 5 + p * 35;
    ctx.fillStyle = `rgba(255,255,255,${0.45 + p * 0.42})`;
    ctx.fillRect(sim.w / 2 - dashW / 2, y, dashW, dashH);
  }
  ctx.strokeStyle = "rgba(72,78,86,0.18)";
  ctx.lineWidth = 1.5;
  [0.28, 0.72].forEach((ratio) => {
    ctx.beginPath();
    ctx.moveTo(sim.w * (0.5 + (ratio - 0.5) * 0.21), horizon);
    ctx.lineTo(sim.w * ratio, sim.h);
    ctx.stroke();
  });
  ctx.restore();

  const railX = (side: -1 | 1, p: number) => {
    const top = sim.w * (side < 0 ? 0.395 : 0.605);
    const bottom = sim.w * (side < 0 ? 0.015 : 0.985);
    return top + (bottom - top) * p;
  };
  const railY = (p: number) => horizon + p * p * (sim.h - horizon);

  ctx.strokeStyle = "#7c2028";
  ctx.lineCap = "round";
  for (const side of [-1, 1] as const) {
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(railX(side, 0), railY(0));
    ctx.lineTo(railX(side, 1), railY(1));
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let index = 1; index <= 13; index++) {
      const p = index / 13;
      const x = railX(side, p);
      const y = railY(p);
      const post = 12 + p * 54;
      ctx.beginPath();
      ctx.moveTo(x, y + 3);
      ctx.lineTo(x + side * (5 + p * 16), y - post);
      ctx.stroke();
    }
  }

  const towerY = horizon + sim.h * 0.055;
  for (const side of [-1, 1] as const) {
    const x = railX(side, 0.24);
    const towerH = 58;
    ctx.fillStyle = "#8f2830";
    ctx.strokeStyle = "#571a20";
    ctx.lineWidth = 3;
    ctx.fillRect(x - 8, towerY - towerH, 16, towerH + 20);
    ctx.strokeRect(x - 8, towerY - towerH, 16, towerH + 20);
    ctx.fillRect(x - 17, towerY - towerH + 8, 34, 8);
    ctx.strokeRect(x - 17, towerY - towerH + 8, 34, 8);
  }

  ctx.strokeStyle = "#8f2830";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(railX(-1, 0), horizon - 8);
  ctx.bezierCurveTo(sim.w * 0.08, horizon + 20, sim.w * 0.12, sim.h * 0.48, railX(-1, 1), sim.h - 36);
  ctx.moveTo(railX(1, 0), horizon - 8);
  ctx.bezierCurveTo(sim.w * 0.92, horizon + 20, sim.w * 0.88, sim.h * 0.48, railX(1, 1), sim.h - 36);
  ctx.stroke();
}

function drawEntities(ctx: CanvasRenderingContext2D, sim: Simulation) {
  const ordered = [...sim.entities].sort((a, b) => a.y - b.y);
  for (const entity of ordered) {
    if (entity.kind === "enemy") drawEnemy(ctx, entity, sim);
    if (entity.kind === "gate") drawGate(ctx, entity, sim);
    if (entity.kind === "xp") drawXp(ctx, entity, sim.now);
    if (entity.kind === "pod") drawPod(ctx, entity, sim);
  }
}

function drawEnemy(ctx: CanvasRenderingContext2D, enemy: EnemyEntity, sim: Simulation) {
  const perspective = Math.max(0, Math.min(1, (enemy.y - sim.h * 0.08) / (sim.h * 0.84)));
  const scale = 0.42 + perspective * 0.72 + enemy.variant * 0.06;
  const bob = Math.sin(sim.now * 9 + enemy.id) * 2;
  ctx.save();
  ctx.translate(enemy.x, enemy.y + bob);
  ctx.scale(scale, scale);
  ctx.fillStyle = "rgba(25,32,39,0.24)";
  ctx.beginPath();
  ctx.ellipse(0, 29, 19 + enemy.variant * 6, 7 + enemy.variant, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#42242a";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";

  const stride = Math.sin(sim.now * 10 + enemy.id) * 5;
  ctx.strokeStyle = "#55333a";
  ctx.lineWidth = 7 + enemy.variant;
  ctx.beginPath();
  ctx.moveTo(-6, 13);
  ctx.lineTo(-7 + stride, 29);
  ctx.moveTo(6, 13);
  ctx.lineTo(7 - stride, 29);
  ctx.stroke();

  ctx.strokeStyle = "#f0c5ad";
  ctx.lineWidth = 6 + enemy.variant;
  ctx.beginPath();
  ctx.moveTo(-12, -5);
  ctx.lineTo(-18 - stride * 0.4, 11);
  ctx.moveTo(12, -5);
  ctx.lineTo(18 + stride * 0.4, 11);
  ctx.stroke();

  const body = ctx.createLinearGradient(-15, -15, 15, 18);
  body.addColorStop(0, enemy.variant === 2 ? "#d95d61" : "#fff9ee");
  body.addColorStop(1, enemy.variant === 0 ? "#d9d8d2" : "#b64249");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.roundRect(-14 - enemy.variant * 2, -13, 28 + enemy.variant * 4, 31, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#f0c5ad";
  ctx.beginPath();
  ctx.arc(0, -23, 10 + enemy.variant, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#d93641";
  ctx.beginPath();
  ctx.arc(0, -27, 12 + enemy.variant, Math.PI, Math.PI * 2);
  ctx.lineTo(14 + enemy.variant, -25);
  ctx.lineTo(-12 - enemy.variant, -25);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  if (enemy.variant === 1) {
    ctx.fillStyle = "#a62e37";
    ctx.fillRect(-22, -8, 9, 27);
    ctx.strokeRect(-22, -8, 9, 27);
  }
  if (enemy.variant === 2) {
    ctx.strokeStyle = "#3e3b40";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-18, -10);
    ctx.lineTo(21, 9);
    ctx.stroke();
  }

  ctx.fillStyle = "#40242a";
  ctx.beginPath();
  ctx.arc(-3.5, -23, 1.3, 0, Math.PI * 2);
  ctx.arc(3.5, -23, 1.3, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(44,24,29,0.9)";
  ctx.fillRect(-24, -49, 48, 18);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 13px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(Math.max(0, Math.ceil(enemy.hp)).toString(), 0, -40);
  ctx.restore();
}

function drawGate(ctx: CanvasRenderingContext2D, gate: GateEntity, sim: Simulation) {
  const perspective = Math.max(0, Math.min(1, (gate.y - sim.h * 0.08) / (sim.h * 0.84)));
  const scale = 0.52 + perspective * 0.58;
  const gateWidth = Math.min(142, sim.w * 0.285);
  const gateHeight = 96;
  ctx.save();
  ctx.translate(gate.x, gate.y);
  ctx.scale(scale, scale);
  if (gate.disabled) ctx.globalAlpha = 0.34;
  ctx.fillStyle = "rgba(18,38,50,0.24)";
  ctx.beginPath();
  ctx.ellipse(4, gateHeight / 2 + 13, gateWidth * 0.48, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = gate.hitPulse > 0 ? "#ffffff" : "rgba(54,217,255,0.68)";
  ctx.shadowBlur = gate.hitPulse > 0 ? 22 : 12;
  ctx.strokeStyle = "#163f58";
  ctx.lineWidth = 4;
  ctx.fillStyle = gate.disabled ? "#8d979d" : gate.hitPulse > 0 ? "#e9fbff" : "#36b9ed";
  ctx.fillRect(-gateWidth / 2, -gateHeight / 2, gateWidth, gateHeight);
  ctx.strokeRect(-gateWidth / 2, -gateHeight / 2, gateWidth, gateHeight);
  ctx.fillStyle = gate.disabled ? "#6d757a" : "#167aa8";
  ctx.fillRect(-gateWidth / 2 - 7, -gateHeight / 2 - 9, 8, gateHeight + 27);
  ctx.fillRect(gateWidth / 2 - 1, -gateHeight / 2 - 9, 8, gateHeight + 27);
  ctx.strokeRect(-gateWidth / 2 - 7, -gateHeight / 2 - 9, 8, gateHeight + 27);
  ctx.strokeRect(gateWidth / 2 - 1, -gateHeight / 2 - 9, 8, gateHeight + 27);
  ctx.shadowBlur = 0;
  ctx.fillStyle = gate.disabled ? "#d0d5d7" : "#f7fcff";
  ctx.fillRect(-gateWidth / 2 + 7, -gateHeight / 2 + 8, gateWidth - 14, 48);
  ctx.fillStyle = "#163047";
  ctx.font = `900 ${fitFont(gate.label, gateWidth - 18, 17)}px Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  wrapCanvasText(ctx, gate.label, 0, -14, gateWidth - 18, 18);
  ctx.fillStyle = gate.disabled ? "#626b70" : "#ffffff";
  ctx.font = `900 ${gate.maxHp >= 100 ? 22 : 25}px Arial, sans-serif`;
  ctx.fillText(gate.disabled ? "X" : Math.max(0, Math.ceil(gate.hp)).toString(), 0, 29);
  ctx.fillStyle = "rgba(12,46,65,0.32)";
  ctx.fillRect(-gateWidth / 2 + 8, gateHeight / 2 - 9, gateWidth - 16, 5);
  ctx.fillStyle = gate.disabled ? "#707a80" : "#ffd24a";
  ctx.fillRect(-gateWidth / 2 + 8, gateHeight / 2 - 9, (gateWidth - 16) * Math.max(0, gate.hp / gate.maxHp), 5);
  ctx.restore();
}

function fitFont(text: string, maxWidth: number, maxSize: number) {
  if (text.length <= 9) return maxSize;
  if (text.length <= 15) return Math.max(12, maxSize - 2);
  return Math.max(10, maxSize - 4);
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const attempt = line ? `${line} ${word}` : word;
    if (ctx.measureText(attempt).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = attempt;
  }
  if (line) lines.push(line);
  const visible = lines.slice(0, 2);
  visible.forEach((value, index) => ctx.fillText(value, x, y + (index - (visible.length - 1) / 2) * lineHeight));
}

function drawXp(ctx: CanvasRenderingContext2D, xp: XpEntity, time: number) {
  const pulse = 1 + Math.sin(time * 9 + xp.id) * 0.13;
  ctx.save();
  ctx.translate(xp.x, xp.y);
  ctx.scale(pulse, pulse);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = "#ffd24a";
  ctx.strokeStyle = "#0a0518";
  ctx.lineWidth = 3;
  ctx.fillRect(-7, -7, 14, 14);
  ctx.strokeRect(-7, -7, 14, 14);
  ctx.restore();
}

function drawPod(ctx: CanvasRenderingContext2D, pod: PodEntity, sim: Simulation) {
  const perspective = Math.max(0, Math.min(1, (pod.y - sim.h * 0.08) / (sim.h * 0.84)));
  const scale = 0.5 + perspective * 0.65;
  ctx.save();
  ctx.translate(pod.x, pod.y + Math.sin(sim.now * 5 + pod.id) * 3);
  ctx.scale(scale, scale);
  ctx.fillStyle = "rgba(25,32,39,0.24)";
  ctx.beginPath();
  ctx.ellipse(0, 31, 36, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#4a2a16";
  ctx.lineWidth = 4;
  const wood = ctx.createLinearGradient(-34, 0, 34, 0);
  wood.addColorStop(0, "#8b4c22");
  wood.addColorStop(0.5, "#d68a3f");
  wood.addColorStop(1, "#75401f");
  ctx.fillStyle = wood;
  ctx.beginPath();
  ctx.roundRect(-34, -24, 68, 56, 10);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(92,47,20,0.55)";
  ctx.lineWidth = 2;
  [-17, 0, 17].forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, -22);
    ctx.lineTo(x, 30);
    ctx.stroke();
  });
  ctx.strokeStyle = "#54301e";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-33, -13);
  ctx.lineTo(33, -13);
  ctx.moveTo(-33, 21);
  ctx.lineTo(33, 21);
  ctx.stroke();

  ctx.strokeStyle = "#133d58";
  ctx.lineWidth = 4;
  ctx.fillStyle = "#36b9ed";
  ctx.fillRect(-18, -45, 36, 20);
  ctx.strokeRect(-18, -45, 36, 20);
  ctx.save();
  ctx.rotate(-0.18);
  ctx.fillRect(-3, -61, 42, 11);
  ctx.strokeRect(-3, -61, 42, 11);
  ctx.restore();

  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#4a2a16";
  ctx.lineWidth = 4;
  ctx.font = "900 16px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeText(pod.modifier, 0, 4);
  ctx.fillText(pod.modifier, 0, 4);
  ctx.fillStyle = "#3c2519";
  ctx.fillRect(-28, 23, 56, 6);
  ctx.fillStyle = "#ffd24a";
  ctx.fillRect(-27, 24, 54 * Math.max(0, pod.hp / pod.maxHp), 4);
  ctx.restore();
}

function drawBullets(ctx: CanvasRenderingContext2D, sim: Simulation) {
  ctx.save();
  ctx.lineCap = "square";
  for (const bullet of sim.bullets) {
    ctx.strokeStyle = sim.weapon >= 5 ? "#ff9ad5" : "#7ce8c3";
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 8;
    ctx.lineWidth = 3 + sim.weapon * 0.25;
    ctx.beginPath();
    ctx.moveTo(bullet.x, bullet.y + 15);
    ctx.lineTo(bullet.x - bullet.vx * 0.018, bullet.y);
    ctx.stroke();
  }
  for (const bullet of sim.enemyBullets) {
    ctx.fillStyle = "#ff5d5d";
    ctx.shadowColor = "#ff5d5d";
    ctx.shadowBlur = 10;
    ctx.fillRect(bullet.x - 5, bullet.y - 8, 10, 16);
  }
  ctx.restore();
}

function drawPlayer(ctx: CanvasRenderingContext2D, sim: Simulation) {
  const y = sim.h - 92;
  const shown = Math.min(64, sim.army);
  const columns = shown > 42 ? 9 : shown > 22 ? 7 : 5;
  const formation = Array.from({ length: shown }, (_, index) => {
    const row = Math.floor(index / columns);
    const col = index % columns;
    const inRow = Math.min(columns, shown - row * columns);
    return {
      index,
      x: sim.playerX + (col - (inRow - 1) / 2) * (shown > 42 ? 13 : 16),
      y: y + 58 - row * 15,
      scale: Math.max(0.42, 0.63 - row * 0.025),
    };
  }).sort((a, b) => a.y - b.y);
  ctx.save();
  if (sim.army >= 12) {
    const radius = 48 + Math.min(46, Math.sqrt(sim.army) * 4);
    const glow = ctx.createRadialGradient(sim.playerX, y + 20, 8, sim.playerX, y + 20, radius);
    glow.addColorStop(0, "rgba(54,217,255,0.25)");
    glow.addColorStop(1, "rgba(54,217,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.ellipse(sim.playerX, y + 28, radius, radius * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const pip of formation) {
    drawPip(ctx, pip.x, pip.y, pip.scale, sim.now + pip.index * 0.13);
  }

  ctx.translate(sim.playerX, y + sim.recoil * 4);
  ctx.fillStyle = "rgba(18,38,50,0.32)";
  ctx.beginPath();
  ctx.ellipse(0, 38, 48, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#153950";
  ctx.lineWidth = 4;
  ctx.fillStyle = "#226890";
  ctx.beginPath();
  ctx.ellipse(-31, 27, 17, 14, 0, 0, Math.PI * 2);
  ctx.ellipse(31, 27, 17, 14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const base = ctx.createLinearGradient(-36, 0, 36, 36);
  base.addColorStop(0, "#e8fbff");
  base.addColorStop(1, "#36b9ed");
  ctx.fillStyle = base;
  ctx.beginPath();
  ctx.roundRect(-36, 0, 72, 34, 8);
  ctx.fill();
  ctx.stroke();
  const barrel = ctx.createLinearGradient(-14, -55, 14, 10);
  barrel.addColorStop(0, "#ffffff");
  barrel.addColorStop(0.25, sim.weapon >= 5 ? "#ff9ad5" : "#36d9ff");
  barrel.addColorStop(1, sim.weapon >= 5 ? "#c24791" : "#167aa8");
  ctx.fillStyle = barrel;
  const barrelSpread = sim.weapon >= 4 ? 11 : 0;
  [-barrelSpread, barrelSpread].filter((value, index, list) => index === 0 || value !== list[index - 1]).forEach((offset) => {
    ctx.fillRect(offset - 9, -58, 18, 67);
    ctx.strokeRect(offset - 9, -58, 18, 67);
  });
  ctx.fillStyle = "#ffd24a";
  ctx.fillRect(-17, -54, 34, 8);
  ctx.fillStyle = "#164d6d";
  ctx.beginPath();
  ctx.roundRect(-27, 10, 54, 18, 7);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 13px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(`${sim.army}`, 0, 19);
  ctx.restore();
}

function drawPip(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, time: number) {
  ctx.save();
  ctx.translate(x, y + Math.sin(time * 9) * 2);
  ctx.scale(scale, scale);
  ctx.fillStyle = "rgba(18,38,50,0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 18, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#153950";
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#226890";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-4, 10);
  ctx.lineTo(-5 + Math.sin(time * 9) * 2, 19);
  ctx.moveTo(4, 10);
  ctx.lineTo(5 - Math.sin(time * 9) * 2, 19);
  ctx.stroke();
  ctx.strokeStyle = "#153950";
  ctx.lineWidth = 2.5;
  const body = ctx.createLinearGradient(-9, -8, 9, 15);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(1, "#b8dce8");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.roundRect(-8, 0, 16, 14, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#f1c9ac";
  ctx.beginPath();
  ctx.arc(0, -5, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#36d9ff";
  ctx.beginPath();
  ctx.arc(0, -8, 10, Math.PI, Math.PI * 2);
  ctx.lineTo(11, -7);
  ctx.lineTo(-9, -7);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#153950";
  ctx.beginPath();
  ctx.arc(-3, -5, 1.2, 0, Math.PI * 2);
  ctx.arc(3, -5, 1.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBoss(ctx: CanvasRenderingContext2D, sim: Simulation) {
  const boss = sim.boss;
  if (!boss) return;
  ctx.save();
  ctx.translate(boss.x, boss.y + Math.sin(boss.age * 3) * 5);
  ctx.fillStyle = "rgba(18,38,50,0.3)";
  ctx.beginPath();
  ctx.ellipse(0, 66, 64, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  const accents = ["#36d9ff", "#ffd24a", "#ff9ad5"];
  const accent = accents[boss.style];
  ctx.shadowColor = boss.hitFlash > 0 ? "#ffffff" : "rgba(217,54,65,0.55)";
  ctx.shadowBlur = boss.hitFlash > 0 ? 30 : 14;
  ctx.strokeStyle = "#44252a";
  ctx.lineWidth = 6;
  ctx.lineJoin = "round";

  const stride = Math.sin(boss.age * 4) * 7;
  ctx.strokeStyle = "#33343a";
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(-18, 28);
  ctx.lineTo(-20 + stride, 64);
  ctx.moveTo(18, 28);
  ctx.lineTo(20 - stride, 64);
  ctx.stroke();

  ctx.strokeStyle = boss.hitFlash > 0 ? "#fff5f4" : "#d84a50";
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.moveTo(-35, -25);
  ctx.lineTo(-52 - stride * 0.4, 20);
  ctx.moveTo(35, -25);
  ctx.lineTo(52 + stride * 0.4, 20);
  ctx.stroke();

  ctx.strokeStyle = "#44252a";
  ctx.lineWidth = 6;
  const jacket = ctx.createLinearGradient(-46, -43, 46, 42);
  jacket.addColorStop(0, boss.hitFlash > 0 ? "#fff8f6" : "#ef6a68");
  jacket.addColorStop(1, boss.hitFlash > 0 ? "#ffd8d8" : "#a92836");
  ctx.fillStyle = jacket;
  ctx.beginPath();
  ctx.roundRect(-43, -43, 86, 82, 20);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#f5f1e7";
  ctx.beginPath();
  ctx.moveTo(-15, -40);
  ctx.lineTo(15, -40);
  ctx.lineTo(22, 27);
  ctx.lineTo(-22, 27);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.fillRect(-7, -35, 14, 43);

  ctx.fillStyle = "#efc1a2";
  ctx.beginPath();
  ctx.arc(0, -63, 25, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#e3a63c";
  ctx.beginPath();
  ctx.arc(0, -68, 27, Math.PI, Math.PI * 2);
  ctx.lineTo(27, -63);
  ctx.lineTo(-25, -63);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#3f2528";
  ctx.beginPath();
  ctx.arc(-8, -64, 2.5, 0, Math.PI * 2);
  ctx.arc(8, -64, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-9, -51, 18, 4);

  ctx.strokeStyle = "#2d3940";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(48, 2);
  ctx.lineTo(70, -32);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = "#392429";
  ctx.fillRect(-48, 72, 96, 10);
  ctx.fillStyle = "#ff5d5d";
  ctx.fillRect(-46, 74, 92 * Math.max(0, boss.hp / boss.maxHp), 6);
  ctx.fillStyle = "rgba(55,29,33,0.92)";
  ctx.fillRect(-52, -104, 104, 26);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 17px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(Math.max(0, Math.ceil(boss.hp)).toString(), 0, -91);
  ctx.restore();
}

function drawEffects(ctx: CanvasRenderingContext2D, sim: Simulation) {
  for (const particle of sim.particles) {
    ctx.globalAlpha = Math.min(1, particle.life * 2);
    ctx.fillStyle = particle.color;
    ctx.fillRect(particle.x - particle.size / 2, particle.y - particle.size / 2, particle.size, particle.size);
  }
  ctx.globalAlpha = 1;
  for (const floater of sim.floaters) {
    ctx.globalAlpha = Math.min(1, floater.life * 2);
    ctx.fillStyle = floater.color;
    ctx.strokeStyle = "#0a0518";
    ctx.lineWidth = floater.big ? 5 : 3;
    ctx.font = `900 ${floater.big ? 18 : 12}px monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeText(floater.text, floater.x, floater.y);
    ctx.fillText(floater.text, floater.x, floater.y);
  }
  ctx.globalAlpha = 1;
}

function drawAnswerEcho(ctx: CanvasRenderingContext2D, sim: Simulation) {
  const echo = sim.answerEcho;
  if (!echo) return;
  const progress = Math.min(1, echo.life * 3);
  const panelWidth = Math.min(sim.w - 34, 370);
  const panelHeight = 116;
  const x = sim.w / 2 - panelWidth / 2;
  const y = sim.h * 0.28;
  ctx.save();
  ctx.globalAlpha = progress;
  ctx.fillStyle = "rgba(255,255,255,0.96)";
  ctx.strokeStyle = "#241a4a";
  ctx.lineWidth = 5;
  ctx.fillRect(x, y, panelWidth, panelHeight);
  ctx.strokeRect(x, y, panelWidth, panelHeight);
  ctx.fillStyle = echo.correct ? "#7ce8c3" : "#ff6b72";
  ctx.fillRect(x + 5, y + 5, panelWidth - 10, 13);
  ctx.fillStyle = "#241a4a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 20px Arial, sans-serif";
  ctx.fillText(`${echo.prompt} = ${echo.answer}`, sim.w / 2, y + 50, panelWidth - 24);
  ctx.fillStyle = echo.correct ? "#3b9d7f" : "#d33b4d";
  ctx.font = "900 16px Arial, sans-serif";
  ctx.fillText(echo.correct ? `CORRECT  ${echo.modifier}` : `WRONG  ${echo.modifier}`, sim.w / 2, y + 82);
  ctx.fillStyle = "#6a6080";
  ctx.font = "700 10px Arial, sans-serif";
  ctx.fillText(echo.correct ? "KEEP THE WORD · KEEP THE POWER" : "READ BEFORE YOU COMMIT", sim.w / 2, y + 103);
  ctx.restore();
}

function drawTransition(ctx: CanvasRenderingContext2D, sim: Simulation) {
  ctx.fillStyle = "rgba(10,5,24,0.72)";
  ctx.fillRect(0, sim.h * 0.35, sim.w, 105);
  ctx.fillStyle = "#ffd24a";
  ctx.strokeStyle = "#0a0518";
  ctx.lineWidth = 7;
  ctx.font = "900 28px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeText(sim.transitionText, sim.w / 2, sim.h * 0.35 + 44);
  ctx.fillText(sim.transitionText, sim.w / 2, sim.h * 0.35 + 44);
  ctx.fillStyle = "#7ce8c3";
  ctx.font = "700 11px monospace";
  ctx.fillText("CANNON UPGRADED · THREATS INCREASED", sim.w / 2, sim.h * 0.35 + 73);
}
