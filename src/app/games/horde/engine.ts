"use client";

import { GameQuestion } from "@/lib/gameQuestions";
import { shuffled } from "@/lib/random";
import { sfx } from "@/lib/audio";

/**
 * Horde Rush engine — the mob-control simulation behind /games/horde.
 *
 * Pure canvas + rAF, no React inside: the page hands over a canvas, a
 * question-batch factory and two callbacks (HUD snapshots at ~12 Hz,
 * final result once the horde is wiped). Palette and fonts are read
 * from the live CSS theme at init so the canvas always matches the
 * app's pixel-night skin.
 *
 * Balance model — words are the ONLY way the horde grows:
 *   correct gate  → +G(stage) pips, flat, no multipliers
 *   wrong gate    → −1.5·G pips (guessing has negative expected value)
 *   gun crates    → weapon level (fire rate), never pips
 *   the WALL      → sized from the stage-start army assuming a perfect
 *                   stage minus exactly one miss: 0 misses clears with
 *                   margin, 1 miss barely clears (if you also shoot
 *                   well), 2+ misses cannot win.
 */

export const START_ARMY = 6;
export const WORD_GATES_PER_STAGE = 4;
const MAX_ARMY = 999;
const MAX_RENDERED = 40;
const FEVER_SECONDS = 8;
const CLASH_GAP = 52;
/** the wall can be shot down only this far before contact */
const WALL_PREKILL_RATIO = 0.22;

export interface HudState {
  army: number;
  score: number;
  stage: number;
  streak: number;
  fever: boolean;
  segment: Segment;
  prompt: string;
  promptCjk: boolean;
  gateNumber: number;
  wall: number;
}

export interface AnswerLog {
  prompt: string;
  picked: string;
  ok: boolean;
}

export interface RunResult {
  score: number;
  stage: number;
  peak: number;
  correct: number;
  wrong: number;
  bestStreak: number;
  kills: number;
  gems: number;
  xp: number;
  answers: AnswerLog[];
  defeat: "wall" | "combat" | "gate" | "quit";
  wallRemaining: number;
  wallStart: number;
}

export interface Engine {
  destroy: () => void;
  setAim: (ratio: number) => void;
  setPaused: (paused: boolean) => void;
  /** end the run now through the normal onOver path (map-challenge triumph) */
  endRun: () => void;
}

export type Segment = "march" | "clash" | "stagebreak";

/* ── pixel sprite grids (shared with the page's menu artwork) ──
   O outline · H helmet · L helmet shine · P body · W eye white
   B pupil/brow · K blush/crown gold · F foot · Y crate · D dark · G gem */

export const ALLY_BODY = [
  "...OOOOOO...",
  "..OHHHHHHO..",
  ".OHHHHHHHHO.",
  ".OHLHHHHHHO.",
  ".OOOOOOOOOO.",
  ".OPPPPPPPPO.",
  ".OPWBPPWBPO.",
  ".OPPPPPPPPO.",
  ".OPKPPPPKPO.",
  "..OPPPPPPO..",
];
export const ENEMY_BODY = [
  "...OOOOOO...",
  "..OHHHHHHO..",
  ".OHHHHHHHHO.",
  ".OHLHHHHHHO.",
  ".OOOOOOOOOO.",
  ".OPPPPPPPPO.",
  ".OPBPPPPBPO.",
  ".OPWBPPWBPO.",
  ".OPPPPPPPPO.",
  "..OPPPPPPO..",
];
/** boss = enemy body wearing a gold crown */
const BOSS_CROWN = [".K.K.KK.K.K.", ".KKKKKKKKKK."];
export const LEGS_A = "..OFO..OFO..";
export const LEGS_B = "...OFOOFO...";

/** gun crate: lilac box, cross brace, gold pistol glyph */
const CRATE_GRID = [
  "OOOOOOOOOOOO",
  "OLLLLLLLLLLO",
  "OLDLLLLLLDLO",
  "OLLDGGGGLLLO",
  "OLLLGGDDDLLO",
  "OLLLGGLLLLLO",
  "OLLDGGLLLDLO",
  "OLDLLLLLLLDO",
  "OLLLLLLLLLLO",
  "OOOOOOOOOOOO",
];
const GEM_GRID = ["...O...", "..OGO..", ".OGGGO.", "OGGWGGO", ".OGGGO.", "..OGO..", "...O..."];

export const ALLY_COLORS: Record<string, string> = {
  O: "#0a0518",
  F: "#0a0518",
  H: "#7ce8c3",
  L: "#d9fff1",
  P: "#ff9ad5",
  W: "#fdf2ff",
  B: "#1a0b24",
  K: "#ffd24a",
};
export const ENEMY_COLORS: Record<string, string> = {
  O: "#0a0518",
  F: "#0a0518",
  H: "#7a1830",
  L: "#c94a63",
  P: "#ff5d5d",
  W: "#fdf2ff",
  B: "#1a0b24",
  K: "#ffd24a",
};
const CRATE_COLORS: Record<string, string> = { O: "#0a0518", L: "#c39bff", D: "#7a5fae", G: "#ffd24a" };
const GEM_COLORS: Record<string, string> = { O: "#0a0518", G: "#7ce8c3", W: "#fdf2ff" };

/* ── internal data model ──────────────────────────────────── */

interface GateOption {
  label: string;
  cjk: boolean;
  correct: boolean;
}

interface WordGateEnt {
  id: number;
  y: number;
  speed: number;
  prompt: string;
  promptCjk: boolean;
  left: GateOption;
  right: GateOption;
  resolved: boolean;
  chosen: "left" | "right" | null;
  flash: number;
  dead?: boolean;
}

interface CrateEnt {
  id: number;
  x: number;
  y: number;
  speed: number;
  hp: number;
  maxHp: number;
  dead?: boolean;
}

interface EnemyEnt {
  id: number;
  x: number;
  y: number;
  speed: number;
  hp: number;
  maxHp: number;
  variant: 0 | 1 | 2; // line grunt · brute · crowned boss
  hitFlash: number;
  dead?: boolean;
}

interface GemEnt {
  id: number;
  x: number;
  y: number;
  speed: number;
  dead?: boolean;
}

interface WallEnt {
  y: number;
  speed: number;
  count: number;
  start: number;
  hpBuffer: number;
  prekilled: number;
  jitter: number[];
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  tint: number;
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

interface Muzzle {
  x: number;
  y: number;
  life: number;
}

interface Echo {
  prompt: string;
  promptCjk: boolean;
  picked: string;
  pickedCjk: boolean;
  modifier: string;
  ok: boolean;
  life: number;
}

type SpawnEvent =
  | { t: number; kind: "line"; variant: 0 | 1; count: number }
  | { t: number; kind: "crate"; lane: number }
  | { t: number; kind: "wordgate" | "boss" | "wall" };

interface Simulation {
  w: number;
  h: number;
  dpr: number;
  now: number;
  paused: boolean;
  ended: boolean;
  endTimer: number;
  /* horde */
  crowdX: number;
  aimX: number;
  army: number;
  peak: number;
  stageStartArmy: number;
  /* meta */
  score: number;
  xp: number;
  stage: number;
  weapon: number;
  streak: number;
  bestStreak: number;
  fever: number;
  kills: number;
  gems: number;
  correct: number;
  wrong: number;
  gateNumber: number;
  answers: AnswerLog[];
  defeat: RunResult["defeat"];
  /* flow */
  segment: Segment;
  segmentTime: number;
  events: SpawnEvent[];
  eventIndex: number;
  clashAcc: number;
  fireAcc: number;
  hudAcc: number;
  roadScroll: number;
  towerScroll: number;
  shake: number;
  flash: number;
  nextId: number;
  /* entities */
  wordGates: WordGateEnt[];
  crates: CrateEnt[];
  enemies: EnemyEnt[];
  gems2: GemEnt[];
  wall: WallEnt | null;
  bullets: Bullet[];
  particles: Particle[];
  floaters: Floater[];
  muzzles: Muzzle[];
  echo: Echo | null;
  wallRemaining: number;
  wallStart: number;
}

/* ═══════════════════════════ engine ═════════════════════════ */

export function createEngine({
  canvas,
  reduceMotion,
  cjkClass,
  makeBatch,
  onHud,
  onOver,
}: {
  canvas: HTMLCanvasElement;
  reduceMotion: boolean;
  cjkClass: string;
  makeBatch: () => GameQuestion[];
  onHud: (hud: HudState) => void;
  onOver: (result: RunResult) => void;
}): Engine {
  const rawCtx = canvas.getContext("2d");
  if (!rawCtx)
    return { destroy: () => undefined, setAim: () => undefined, setPaused: () => undefined, endRun: () => undefined };
  const ctx: CanvasRenderingContext2D = rawCtx;

  /* palette + fonts pulled from the live theme so the canvas always
     matches the app's pixel-night skin */
  const css = getComputedStyle(document.documentElement);
  const cvar = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  const PAL = {
    void0: cvar("--void", "#150d28"),
    void2: cvar("--void-2", "#1c1236"),
    void3: cvar("--void-3", "#241a4a"),
    glassStrong: cvar("--glass-strong", "#2c2158"),
    outline: cvar("--outline", "#0a0518"),
    ink: cvar("--ink", "#fdf2ff"),
    inkOnBlock: cvar("--ink-on-block", "#1a0b24"),
    brandA: cvar("--brand-a", "#ff6bc1"),
    brandB: cvar("--brand-b", "#ffd24a"),
    brandC: cvar("--brand-c", "#7ce8c3"),
    blockBlue: cvar("--block-blue", "#7cb8ff"),
    blockLilac: cvar("--block-lilac", "#c39bff"),
    blockCoral: cvar("--block-coral", "#ff5d5d"),
    blockPink: cvar("--block-pink", "#ff9ad5"),
    good: cvar("--good", "#7ce8a0"),
    bad: cvar("--bad", "#ff5d5d"),
  };
  const displayFont = resolveFontFamily("display");
  const cjkFont = resolveFontFamily(cjkClass) || displayFont;

  /* prebaked sprites */
  const allyA = bakeSprite([...ALLY_BODY, LEGS_A], ALLY_COLORS);
  const allyB = bakeSprite([...ALLY_BODY, LEGS_B], ALLY_COLORS);
  const enemyA = bakeSprite([...ENEMY_BODY, LEGS_A], ENEMY_COLORS);
  const enemyB = bakeSprite([...ENEMY_BODY, LEGS_B], ENEMY_COLORS);
  const bossA = bakeSprite([...BOSS_CROWN, ...ENEMY_BODY, LEGS_A], ENEMY_COLORS);
  const bossB = bakeSprite([...BOSS_CROWN, ...ENEMY_BODY, LEGS_B], ENEMY_COLORS);
  const crateSprite = bakeSprite(CRATE_GRID, CRATE_COLORS);
  const gemSprite = bakeSprite(GEM_GRID, GEM_COLORS);

  /* sprite scales — chunky, phone-readable */
  const ALLY_SCALE = 3.6;
  const GRUNT_SCALE = 4.2;
  const BRUTE_SCALE = 5.4;
  const BOSS_SCALE = 8.4;
  const CRATE_SCALE = 4.2;
  const WALL_SCALE = 3.2;
  const GATE_H = 56;

  /* crowd formation: sunflower spiral, leader in front */
  const SLOTS: { x: number; y: number }[] = [{ x: 0, y: -8 }];
  for (let i = 1; i < MAX_RENDERED + 18; i++) {
    const r = 10.4 * Math.sqrt(i);
    const a = i * 2.399963;
    SLOTS.push({ x: Math.cos(a) * r * 1.35, y: 8 + Math.sin(a) * r * 0.86 });
  }
  const starPts = Array.from({ length: 42 }, () => ({ x: Math.random(), y: Math.random(), p: Math.random() * 6 }));

  /* question stream */
  let queue: GameQuestion[] = makeBatch();
  let qi = 0;
  const nextQuestion = (): GameQuestion | null => {
    if (qi >= queue.length) {
      queue = makeBatch();
      qi = 0;
    }
    return queue[qi] ? queue[qi++] : null;
  };

  const sim: Simulation = {
    w: 1,
    h: 1,
    dpr: 1,
    now: 0,
    paused: false,
    ended: false,
    endTimer: 0,
    crowdX: 0,
    aimX: 0,
    army: START_ARMY,
    peak: START_ARMY,
    stageStartArmy: START_ARMY,
    score: 0,
    xp: 0,
    stage: 1,
    weapon: 0,
    streak: 0,
    bestStreak: 0,
    fever: 0,
    kills: 0,
    gems: 0,
    correct: 0,
    wrong: 0,
    gateNumber: 1,
    answers: [],
    defeat: "combat",
    segment: "march",
    segmentTime: 0,
    events: buildStageScript(1),
    eventIndex: 0,
    clashAcc: 0,
    fireAcc: 0,
    hudAcc: 0,
    roadScroll: 0,
    towerScroll: 0,
    shake: 0,
    flash: 0,
    nextId: 1,
    wordGates: [],
    crates: [],
    enemies: [],
    gems2: [],
    wall: null,
    bullets: [],
    particles: [],
    floaters: [],
    muzzles: [],
    echo: null,
    wallRemaining: 0,
    wallStart: 0,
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
    ctx.setTransform(sim.dpr, 0, 0, sim.dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (!sim.crowdX) {
      sim.crowdX = sim.w / 2;
      sim.aimX = sim.w / 2;
    }
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  const onKeyDown = (e: KeyboardEvent) => {
    if (["ArrowLeft", "ArrowRight", "a", "d", "A", "D"].includes(e.key)) {
      e.preventDefault();
      keys.add(e.key.toLowerCase());
    }
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  pushHud();

  const frame = (time: number) => {
    if (stopped) return;
    const dt = Math.min(0.034, Math.max(0.001, (time - last) / 1000));
    last = time;
    sim.now = time / 1000;
    if (!sim.paused) update(dt);
    draw();
    sim.hudAcc += dt;
    if (sim.hudAcc >= 0.08) {
      sim.hudAcc = 0;
      pushHud();
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return {
    setAim: (ratio) => {
      sim.aimX = clamp(ratio * sim.w, roadL() + 30, roadR() - 30);
    },
    setPaused: (p) => {
      sim.paused = p;
    },
    endRun: () => {
      if (sim.ended || stopped) return;
      sim.ended = true;
      finishRun();
    },
    destroy: () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    },
  };

  /* ── helpers ─────────────────────────────────────────────── */

  function clamp(v: number, lo: number, hi: number) {
    return Math.max(lo, Math.min(hi, v));
  }
  function roadL() {
    return sim.w * 0.07;
  }
  function roadR() {
    return sim.w * 0.93;
  }
  function roadW() {
    return roadR() - roadL();
  }
  function crowdY() {
    return sim.h - 124;
  }
  function roadSpeed() {
    return Math.min(238, 148 + 11 * (sim.stage - 1));
  }
  function renderedCount() {
    return Math.min(sim.army, MAX_RENDERED);
  }
  function dmgScale() {
    return Math.max(1, sim.army / Math.max(1, renderedCount()));
  }
  function fireInterval() {
    const feverMul = sim.fever > 0 ? 0.6 : 1;
    return 0.115 * feverMul * Math.pow(0.9, sim.weapon);
  }
  function estimateDps() {
    const k = clamp(Math.round(renderedCount() * 0.5), 1, 12);
    return (k * dmgScale()) / fireInterval();
  }
  function stageMult() {
    return 1 + 0.35 * (sim.stage - 1);
  }
  function crowdRadius() {
    return 18 + 5 * Math.sqrt(renderedCount());
  }
  function scoreGain(base: number) {
    sim.score += Math.round(base * (sim.fever > 0 ? 2 : 1));
  }

  /** flat pips for a correct gate — the ONLY army growth in the game */
  function gateGain() {
    return 6 + 2 * sim.stage;
  }
  /** flat pips lost on a wrong gate — guessing must not pay */
  function gateLoss() {
    return Math.round(gateGain() * 1.5);
  }
  /** combat-loss budget the wall math assumes for this stage */
  function combatBudget() {
    return 4 + 2 * sim.stage;
  }

  function buildStageScript(stage: number): SpawnEvent[] {
    const events: SpawnEvent[] = [
      { t: 1.6, kind: "line", variant: 0, count: 5 },
      { t: 4.2, kind: "wordgate" },
      { t: 7.4, kind: "crate", lane: Math.random() < 0.5 ? 0.3 : 0.7 },
      { t: 8.8, kind: "line", variant: 0, count: stage >= 2 ? 6 : 5 },
      { t: 11.2, kind: "wordgate" },
      stage >= 2
        ? { t: 14.2, kind: "line", variant: 1, count: 3 }
        : { t: 14.2, kind: "line", variant: 0, count: 5 },
      { t: 16.4, kind: "wordgate" },
      stage >= 2 ? { t: 19.2, kind: "boss" } : { t: 19.2, kind: "line", variant: 1, count: 2 },
      { t: 21.6, kind: "wordgate" },
      { t: 24.2, kind: "line", variant: 0, count: stage >= 3 ? 6 : 5 },
      { t: 26.4, kind: "wall" },
    ];
    return events;
  }

  /* ── update ──────────────────────────────────────────────── */

  function update(dt: number) {
    if (sim.ended) {
      sim.endTimer -= dt;
      updateEffects(dt);
      if (sim.endTimer <= 0) {
        finishRun();
      }
      return;
    }

    const horiz = (keys.has("arrowright") || keys.has("d") ? 1 : 0) - (keys.has("arrowleft") || keys.has("a") ? 1 : 0);
    if (horiz) sim.aimX = clamp(sim.aimX + horiz * sim.w * dt * 0.85, roadL() + 30, roadR() - 30);
    sim.crowdX += (sim.aimX - sim.crowdX) * Math.min(1, dt * 11);
    sim.roadScroll = (sim.roadScroll + dt * roadSpeed()) % 64;
    sim.towerScroll = (sim.towerScroll + dt * roadSpeed()) % 460;
    sim.shake = Math.max(0, sim.shake - dt * 5);
    sim.flash = Math.max(0, sim.flash - dt * 4);
    sim.fever = Math.max(0, sim.fever - dt);

    if (sim.segment === "march") updateMarch(dt);
    if (sim.segment === "clash") updateClash(dt);
    if (sim.segment === "stagebreak") {
      sim.segmentTime += dt;
      if (sim.segmentTime >= 1.7) beginNextStage();
    }

    if (sim.segment !== "stagebreak") fireCrowd(dt);
    updateBullets(dt);
    updateEntities(dt);
    updateEffects(dt);
  }

  function updateMarch(dt: number) {
    sim.segmentTime += dt;
    while (sim.eventIndex < sim.events.length && sim.segmentTime >= sim.events[sim.eventIndex].t) {
      spawnEvent(sim.events[sim.eventIndex]);
      sim.eventIndex += 1;
    }
    const wall = sim.wall;
    if (wall) {
      wall.y += wall.speed * dt;
      if (wall.y >= crowdY() - CLASH_GAP) {
        wall.y = crowdY() - CLASH_GAP;
        sim.segment = "clash";
        sim.clashAcc = 0;
        sim.shake = 1;
        sfx.collapse();
        addFloater(sim.w / 2, sim.h * 0.45, "CLASH!", PAL.bad, true);
      }
    }
  }

  function updateClash(dt: number) {
    const wall = sim.wall;
    if (!wall) {
      sim.segment = "march";
      return;
    }
    sim.clashAcc += dt;
    while (sim.clashAcc >= 0.055) {
      sim.clashAcc -= 0.055;
      const melt = Math.min(Math.ceil(Math.min(sim.army, wall.count) * 0.05) + 2, sim.army, wall.count);
      sim.army -= melt;
      wall.count -= melt;
      const ix = sim.crowdX + (Math.random() - 0.5) * crowdRadius() * 1.6;
      const iy = crowdY() - CLASH_GAP * 0.5 + (Math.random() - 0.5) * 18;
      burst(ix, iy, Math.random() < 0.5 ? PAL.blockPink : PAL.bad, 5);
      if (Math.random() < 0.4) sfx.march();
      sim.shake = Math.min(1, sim.shake + 0.14);

      if (wall.count <= 0) {
        const survivors = Math.max(1, sim.army);
        sim.army = survivors;
        scoreGain(300 * sim.stage + survivors * 12);
        sim.xp += 20;
        addFloater(sim.w / 2, sim.h * 0.4, `WALL DOWN  +${300 * sim.stage + survivors * 12}`, PAL.brandB, true);
        addFloater(sim.w / 2, sim.h * 0.5, `${survivors} PIPS SURVIVE`, PAL.brandC, true);
        confetti();
        sfx.fanfare();
        sim.wall = null;
        sim.segment = "stagebreak";
        sim.segmentTime = 0;
        return;
      }
      if (sim.army <= 0) {
        sim.wallRemaining = wall.count;
        sim.wallStart = wall.start;
        wipe("wall");
        return;
      }
    }
  }

  function beginNextStage() {
    sim.stage += 1;
    sim.segment = "march";
    sim.segmentTime = 0;
    sim.eventIndex = 0;
    sim.events = buildStageScript(sim.stage);
    sim.gateNumber = 1;
    sim.stageStartArmy = sim.army;
    addFloater(sim.w / 2, sim.h * 0.35, `STAGE ${sim.stage}`, PAL.brandB, true);
    sfx.levelUp();
  }

  /* ── spawning ────────────────────────────────────────────── */

  function spawnEvent(ev: SpawnEvent) {
    if (ev.kind === "line") spawnLine(ev.variant, ev.count);
    if (ev.kind === "crate") spawnCrate(ev.lane);
    if (ev.kind === "wordgate") spawnWordGate();
    if (ev.kind === "boss") spawnBoss();
    if (ev.kind === "wall") spawnWall();
  }

  /** a straight rank of enemies marching down in formation — no wiggle */
  function spawnLine(variant: 0 | 1, count: number) {
    const speed = roadSpeed() * (variant === 1 ? 1.05 : 1.18);
    const hp = variant === 1 ? dmgScale() * 7 : dmgScale() * 2;
    for (let i = 0; i < count; i++) {
      sim.enemies.push({
        id: sim.nextId++,
        x: roadL() + (roadW() / (count + 1)) * (i + 1),
        y: -50,
        speed,
        hp,
        maxHp: hp,
        variant,
        hitFlash: 0,
      });
    }
  }

  /** the crowned mid-stage boss: slow, huge, expensive to ignore */
  function spawnBoss() {
    const hp = estimateDps() * 3.0;
    sim.enemies.push({
      id: sim.nextId++,
      x: roadL() + roadW() * 0.5,
      y: -110,
      speed: roadSpeed() * 0.6,
      hp,
      maxHp: hp,
      variant: 2,
      hitFlash: 0,
    });
    addFloater(sim.w / 2, sim.h * 0.3, "CROWNED BRUTE!", PAL.brandB, true);
    sfx.wrong();
  }

  function spawnCrate(lane: number) {
    const hp = estimateDps() * 1.1;
    sim.crates.push({
      id: sim.nextId++,
      x: roadL() + roadW() * lane,
      y: -46,
      speed: roadSpeed() * 1.02,
      hp,
      maxHp: hp,
    });
  }

  function spawnWordGate() {
    const q = nextQuestion();
    if (!q) return;
    const correct = q.options.find((o) => o.correct);
    const distractor = shuffled(q.options.filter((o) => !o.correct))[0];
    if (!correct || !distractor) return;
    const a: GateOption = { label: correct.label, cjk: correct.targetScript, correct: true };
    const b: GateOption = { label: distractor.label, cjk: distractor.targetScript, correct: false };
    const flip = Math.random() < 0.5;
    sim.wordGates.push({
      id: sim.nextId++,
      y: -170,
      speed: roadSpeed(),
      prompt: q.prompt,
      promptCjk: promptNeedsCjk(q),
      left: flip ? a : b,
      right: flip ? b : a,
      resolved: false,
      chosen: null,
      flash: 0,
    });
    sfx.tick();
  }

  /** prompt needs the CJK font only when shown in a CJK target script */
  function promptNeedsCjk(q: GameQuestion): boolean {
    return q.promptTarget && /[　-鿿＀-￯]/.test(q.prompt);
  }

  /**
   * The stage exam. Sized from the army you ENTERED the stage with,
   * assuming perfect play minus exactly one miss (and a combat-loss
   * budget), then padded by the shootable fraction. Outcomes:
   *   0 misses → clear with margin · 1 miss → barely (shoot well!)
   *   2+ misses → the wall wins.
   */
  function spawnWall() {
    const oneErrorArmy =
      sim.stageStartArmy + (WORD_GATES_PER_STAGE - 1) * gateGain() - gateLoss() - combatBudget() - 2;
    const count = clamp(Math.ceil(Math.max(8, oneErrorArmy) * (1 + WALL_PREKILL_RATIO)), 10, 900);
    sim.wall = {
      y: -160,
      speed: roadSpeed() * 0.78,
      count,
      start: count,
      hpBuffer: 0,
      prekilled: 0,
      jitter: Array.from({ length: 48 }, () => (Math.random() - 0.5) * 7),
    };
    addFloater(sim.w / 2, sim.h * 0.3, `THE WALL — ${count} REDS`, PAL.bad, true);
    sfx.wrong();
  }

  /* ── firing + bullets ────────────────────────────────────── */

  function fireCrowd(dt: number) {
    sim.fireAcc += dt;
    const interval = fireInterval();
    while (sim.fireAcc >= interval) {
      sim.fireAcc -= interval;
      const rendered = renderedCount();
      const shots = clamp(Math.round(rendered * 0.5), 1, 12);
      for (let s = 0; s < shots; s++) {
        const slot = SLOTS[Math.floor(Math.random() * rendered)];
        const bx = sim.crowdX + slot.x;
        const by = crowdY() + slot.y * 0.72 - 16;
        sim.bullets.push({
          x: bx,
          y: by,
          vx: (Math.random() - 0.5) * 30,
          vy: -(520 + sim.stage * 8),
          dmg: dmgScale(),
          tint: Math.floor(Math.random() * 3),
        });
        if (Math.random() < 0.5) sim.muzzles.push({ x: bx, y: by - 4, life: 0.06 });
      }
    }
  }

  function updateBullets(dt: number) {
    const wall = sim.wall;
    for (const b of sim.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -20) {
        b.dead = true;
        continue;
      }

      let hitEnemy: EnemyEnt | null = null;
      let hitCrate: CrateEnt | null = null;
      let bestDy = Number.POSITIVE_INFINITY;
      for (const e of sim.enemies) {
        if (e.dead) continue;
        const rx = e.variant === 2 ? 52 : e.variant === 1 ? 34 : 26;
        const ry = e.variant === 2 ? 52 : e.variant === 1 ? 32 : 25;
        const dy = Math.abs(e.y - b.y);
        if (Math.abs(e.x - b.x) <= rx && dy <= ry && dy < bestDy) {
          hitEnemy = e;
          hitCrate = null;
          bestDy = dy;
        }
      }
      for (const crate of sim.crates) {
        if (crate.dead) continue;
        const dy = Math.abs(crate.y - b.y);
        if (Math.abs(crate.x - b.x) <= 27 && dy <= 23 && dy < bestDy) {
          hitCrate = crate;
          hitEnemy = null;
          bestDy = dy;
        }
      }

      if (hitEnemy) {
        b.dead = true;
        hitEnemy.hp -= b.dmg;
        hitEnemy.hitFlash = 0.09;
        burst(b.x, b.y, PAL.brandB, 2);
        if (hitEnemy.hp <= 0) killEnemy(hitEnemy);
        continue;
      }
      if (hitCrate) {
        b.dead = true;
        hitCrate.hp -= b.dmg;
        burst(b.x, b.y, PAL.brandB, 2);
        if (hitCrate.hp <= 0) breakCrate(hitCrate);
        continue;
      }
      if (wall && b.y <= wall.y + 80 && b.y >= wall.y - 40) {
        b.dead = true;
        const prekillCap = Math.ceil(wall.start * WALL_PREKILL_RATIO);
        if (wall.prekilled < prekillCap) {
          wall.hpBuffer += b.dmg;
          const perPip = dmgScale() * 1.35;
          while (wall.hpBuffer >= perPip && wall.count > 0 && wall.prekilled < prekillCap) {
            wall.hpBuffer -= perPip;
            wall.count -= 1;
            wall.prekilled += 1;
            sim.kills += 1;
            scoreGain(Math.round(8 * stageMult()));
            burst(b.x, wall.y + 40 + Math.random() * 26, PAL.bad, 4);
          }
        } else {
          burst(b.x, wall.y + 60, PAL.blockLilac, 1);
        }
      }
    }
    sim.bullets = sim.bullets.filter((b) => !b.dead);
  }

  function killEnemy(e: EnemyEnt) {
    if (e.dead) return;
    e.dead = true;
    sim.kills += 1;
    scoreGain(Math.round(12 * stageMult() * (e.variant + 1)));
    burst(e.x, e.y, e.variant === 2 ? PAL.brandB : PAL.bad, 8 + e.variant * 8);
    if (e.variant === 2) {
      sim.xp += 15;
      scoreGain(500);
      addFloater(e.x, e.y - 30, "BRUTE DOWN +500", PAL.brandB, true);
      sfx.levelUp();
      sim.gems2.push({ id: sim.nextId++, x: e.x - 20, y: e.y, speed: roadSpeed() * 0.9 });
      sim.gems2.push({ id: sim.nextId++, x: e.x + 20, y: e.y, speed: roadSpeed() * 0.9 });
    } else if (Math.random() < 0.2) {
      sim.gems2.push({ id: sim.nextId++, x: e.x, y: e.y, speed: roadSpeed() * 0.9 });
    }
    if (e.variant > 0) sfx.pop();
  }

  function breakCrate(crate: CrateEnt) {
    if (crate.dead) return;
    crate.dead = true;
    burst(crate.x, crate.y, PAL.brandB, 16);
    sfx.stack();
    if (sim.weapon < 6) {
      sim.weapon += 1;
      addFloater(crate.x, crate.y, `GUN UP! LV${sim.weapon + 1}`, PAL.brandA, true);
      sfx.levelUp();
    } else {
      scoreGain(200);
      addFloater(crate.x, crate.y, "MAXED +200", PAL.brandB, true);
    }
  }

  /* ── entity motion + crowd contact ───────────────────────── */

  function updateEntities(dt: number) {
    const cy = crowdY();
    const cr = crowdRadius();

    for (const g of sim.wordGates) {
      g.y += g.speed * dt;
      g.flash = Math.max(0, g.flash - dt);
      if (!g.resolved && g.y >= cy - 34) resolveWordGate(g);
      if (g.y > sim.h + 80) g.dead = true;
    }
    sim.wordGates = sim.wordGates.filter((g) => !g.dead);

    for (const crate of sim.crates) {
      crate.y += crate.speed * dt;
      // an unopened crate simply rolls past — the lost gun is the penalty
      if (crate.y > sim.h + 50) crate.dead = true;
    }
    sim.crates = sim.crates.filter((c) => !c.dead);

    for (const e of sim.enemies) {
      e.y += e.speed * dt;
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.y >= cy - 26 && Math.abs(e.x - sim.crowdX) < cr + (e.variant === 2 ? 44 : 20)) {
        e.dead = true;
        const dmg = e.variant === 2 ? 12 : e.variant === 1 ? 5 : 2;
        damageArmy(dmg);
        burst(e.x, cy - 20, PAL.bad, 12);
        addFloater(e.x, cy - 58, `−${dmg}`, PAL.bad);
      } else if (e.y > sim.h + 70) {
        e.dead = true;
      }
    }
    sim.enemies = sim.enemies.filter((e) => !e.dead);

    for (const gem of sim.gems2) {
      const near = gem.y > sim.h * 0.5 || Math.abs(gem.x - sim.crowdX) < 100;
      if (near) {
        gem.x += (sim.crowdX - gem.x) * Math.min(1, dt * 7);
        gem.speed += dt * 340;
      }
      gem.y += gem.speed * dt;
      if (gem.y >= cy - 16) {
        gem.dead = true;
        sim.gems += 1;
        sim.xp += 3;
        scoreGain(25);
        addFloater(sim.crowdX, cy - 62, "+GEM", PAL.brandC);
        sfx.pop();
      }
      if (gem.y > sim.h + 40) gem.dead = true;
    }
    sim.gems2 = sim.gems2.filter((g) => !g.dead);
  }

  function resolveWordGate(g: WordGateEnt) {
    g.resolved = true;
    g.flash = 1;
    const roadMid = (roadL() + roadR()) / 2;
    const side: "left" | "right" = sim.crowdX < roadMid ? "left" : "right";
    g.chosen = side;
    const picked = side === "left" ? g.left : g.right;
    sim.gateNumber += 1;
    sim.answers.push({ prompt: g.prompt, picked: picked.label, ok: picked.correct });
    if (sim.answers.length > 10) sim.answers.shift();

    if (picked.correct) {
      sim.correct += 1;
      sim.streak += 1;
      sim.bestStreak = Math.max(sim.bestStreak, sim.streak);
      if (sim.streak >= 3) {
        if (sim.fever <= 0) addFloater(sim.crowdX, crowdY() - 130, "FEVER MODE!", PAL.brandA, true);
        sim.fever = FEVER_SECONDS;
      }
      const gain = gateGain();
      growArmy(gain);
      // score jackpots keep the slot-machine sparkle without touching balance
      const roll = Math.random();
      const jackpot = roll < 0.04 ? 5 : roll < 0.2 ? 2 : 1;
      const points = Math.round(150 * stageMult() * (1 + 0.25 * Math.min(sim.streak - 1, 8)) * jackpot);
      scoreGain(points);
      sim.xp += 8;
      const label = jackpot > 1 ? `+${gain}  SCORE ×${jackpot}!` : `+${gain}  CORRECT!`;
      addFloater(sim.crowdX, crowdY() - 96, label, PAL.good, true);
      burst(sim.crowdX, crowdY() - 40, PAL.good, 22);
      confettiSmall(sim.crowdX, crowdY() - 60);
      sfx.correct();
      if (jackpot > 1) sfx.levelUp();
      sim.echo = {
        prompt: g.prompt,
        promptCjk: g.promptCjk,
        picked: picked.label,
        pickedCjk: picked.cjk,
        modifier: `+${gain} PIPS${jackpot > 1 ? ` · SCORE ×${jackpot}` : ""}`,
        ok: true,
        life: 1.7,
      };
    } else {
      sim.wrong += 1;
      sim.streak = 0;
      sim.fever = 0;
      const loss = Math.min(sim.army, gateLoss());
      sim.shake = 1;
      sim.flash = 1;
      addFloater(sim.crowdX, crowdY() - 96, `−${loss}  WRONG`, PAL.bad, true);
      burst(sim.crowdX, crowdY() - 40, PAL.bad, 20);
      sfx.wrong();
      sim.echo = {
        prompt: g.prompt,
        promptCjk: g.promptCjk,
        picked: picked.label,
        pickedCjk: picked.cjk,
        modifier: `−${loss} PIPS`,
        ok: false,
        life: 1.7,
      };
      sim.army -= loss;
      if (sim.army < 1) {
        sim.army = 0;
        wipe("gate");
        return;
      }
    }
  }

  function growArmy(amount: number) {
    sim.army = clamp(sim.army + Math.round(amount), 0, MAX_ARMY);
    sim.peak = Math.max(sim.peak, sim.army);
  }

  function damageArmy(amount: number) {
    sim.army -= Math.round(amount);
    sim.shake = Math.min(1, sim.shake + 0.5);
    sim.flash = Math.min(1, sim.flash + 0.5);
    if (sim.army <= 0) {
      sim.army = 0;
      wipe("combat");
    }
  }

  function wipe(cause: RunResult["defeat"]) {
    if (sim.ended) return;
    sim.ended = true;
    sim.defeat = cause;
    sim.endTimer = 0.95;
    sim.shake = 1;
    sim.flash = 1;
    burst(sim.crowdX, crowdY(), PAL.bad, 40);
    burst(sim.crowdX, crowdY(), PAL.blockPink, 30);
    addFloater(sim.w / 2, sim.h * 0.45, "HORDE WIPED", PAL.bad, true);
    sfx.collapse();
  }

  function finishRun() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    observer.disconnect();
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    onOver({
      score: Math.round(sim.score),
      stage: sim.stage,
      peak: sim.peak,
      correct: sim.correct,
      wrong: sim.wrong,
      bestStreak: sim.bestStreak,
      kills: sim.kills,
      gems: sim.gems,
      xp: sim.xp,
      answers: sim.answers,
      defeat: sim.defeat,
      wallRemaining: sim.wallRemaining,
      wallStart: sim.wallStart,
    });
  }

  /* ── effects ─────────────────────────────────────────────── */

  function updateEffects(dt: number) {
    for (const p of sim.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.life -= dt * (reduceMotion ? 3 : 1);
    }
    sim.particles = sim.particles.filter((p) => p.life > 0);
    for (const f of sim.floaters) {
      f.y -= dt * (f.big ? 34 : 22);
      f.life -= dt * (reduceMotion ? 3 : 1);
    }
    sim.floaters = sim.floaters.filter((f) => f.life > 0);
    for (const m of sim.muzzles) m.life -= dt;
    sim.muzzles = sim.muzzles.filter((m) => m.life > 0);
    if (sim.echo) {
      sim.echo.life -= dt * (reduceMotion ? 2.2 : 1);
      if (sim.echo.life <= 0) sim.echo = null;
    }
  }

  function burst(x: number, y: number, color: string, count: number) {
    const n = reduceMotion ? Math.ceil(count / 3) : count;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = 40 + Math.random() * 130;
      sim.particles.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 30,
        life: 0.3 + Math.random() * 0.45,
        color,
        size: 2 + Math.random() * 4,
      });
    }
  }

  function confetti() {
    const colors = [PAL.brandA, PAL.brandB, PAL.brandC, PAL.blockBlue, PAL.blockLilac];
    for (let i = 0; i < (reduceMotion ? 14 : 60); i++) {
      sim.particles.push({
        x: Math.random() * sim.w,
        y: -10 - Math.random() * 60,
        vx: (Math.random() - 0.5) * 60,
        vy: 120 + Math.random() * 160,
        life: 0.9 + Math.random() * 0.8,
        color: colors[i % colors.length],
        size: 3 + Math.random() * 4,
      });
    }
  }

  function confettiSmall(x: number, y: number) {
    const colors = [PAL.brandA, PAL.brandB, PAL.brandC];
    for (let i = 0; i < (reduceMotion ? 4 : 14); i++) {
      const a = Math.random() * Math.PI - Math.PI;
      const speed = 70 + Math.random() * 120;
      sim.particles.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: 0.5 + Math.random() * 0.4,
        color: colors[i % 3],
        size: 3,
      });
    }
  }

  function addFloater(x: number, y: number, text: string, color: string, big = false) {
    sim.floaters.push({ x: clamp(x, 46, sim.w - 46), y, text, color, life: big ? 1.3 : 0.85, big });
  }

  function pushHud() {
    const nextGate = sim.wordGates.find((g) => !g.resolved);
    onHud({
      army: sim.army,
      score: Math.round(sim.score),
      stage: sim.stage,
      streak: sim.streak,
      fever: sim.fever > 0,
      segment: sim.segment,
      prompt: nextGate?.prompt ?? "",
      promptCjk: nextGate?.promptCjk ?? false,
      gateNumber: Math.min(sim.gateNumber, WORD_GATES_PER_STAGE),
      wall: sim.wall?.count ?? 0,
    });
  }

  /* ── drawing ─────────────────────────────────────────────── */

  function draw() {
    ctx.save();
    const sx = reduceMotion ? 0 : (Math.random() - 0.5) * sim.shake * 9;
    const sy = reduceMotion ? 0 : (Math.random() - 0.5) * sim.shake * 7;
    ctx.translate(Math.round(sx), Math.round(sy));

    drawWorld();
    drawCrates();
    drawEnemies();
    drawWall();
    drawGems();
    drawWordGates();
    drawCrowd();
    drawBullets();
    drawParticles();
    drawFloaters();
    drawEcho();

    if (sim.flash > 0) {
      ctx.fillStyle = PAL.bad;
      ctx.globalAlpha = sim.flash * 0.16;
      ctx.fillRect(-20, -20, sim.w + 40, sim.h + 40);
      ctx.globalAlpha = 1;
    }
    if (sim.fever > 0 && !reduceMotion) {
      const glow = [PAL.brandA, PAL.brandB][Math.floor(sim.now * 4) % 2];
      ctx.strokeStyle = glow;
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, sim.w - 4, sim.h - 4);
    }
    ctx.restore();
  }

  function drawWorld() {
    const { w, h } = sim;
    ctx.fillStyle = PAL.void0;
    ctx.fillRect(-20, -20, w + 40, h + 40);

    // starfield sea beyond the road
    for (const s of starPts) {
      const alpha = 0.25 + 0.5 * (0.5 + 0.5 * Math.sin(sim.now * 1.6 + s.p));
      ctx.globalAlpha = alpha * 0.6;
      ctx.fillStyle = s.p > 4 ? PAL.blockBlue : PAL.ink;
      ctx.fillRect(Math.round(s.x * w), Math.round(s.y * h), 2, 2);
    }
    ctx.globalAlpha = 1;

    // suspension towers + cables scrolling past
    const spacing = 460;
    for (let base = -spacing + sim.towerScroll; base < h + spacing; base += spacing) {
      const ty = Math.round(base);
      for (const side of [roadL() - 13, roadR() + 1]) {
        ctx.fillStyle = PAL.outline;
        ctx.fillRect(Math.round(side) - 2, ty - 66, 16, 70);
        ctx.fillStyle = PAL.blockLilac;
        ctx.fillRect(Math.round(side), ty - 64, 12, 66);
        ctx.fillStyle = PAL.brandA;
        ctx.fillRect(Math.round(side), ty - 64, 12, 5);
      }
      // sagging cable between towers (stepped pixels)
      ctx.fillStyle = PAL.brandA;
      const cableY = ty - 58;
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = roadL() + roadW() * t;
        const sag = Math.sin(Math.PI * t) * 30;
        ctx.fillRect(Math.round(x) - 2, Math.round(cableY + sag), 4, 3);
      }
    }

    // clean road slab — just the deck and a soft edge line, no clutter
    ctx.fillStyle = PAL.outline;
    ctx.fillRect(Math.round(roadL()) - 7, -20, Math.round(roadW()) + 14, h + 40);
    ctx.fillStyle = PAL.void3;
    ctx.fillRect(Math.round(roadL()), -20, Math.round(roadW()), h + 40);
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = PAL.blockLilac;
    ctx.fillRect(Math.round(roadL()) + 2, -20, 2, h + 40);
    ctx.fillRect(Math.round(roadR()) - 4, -20, 2, h + 40);
    ctx.globalAlpha = 1;

    // rails
    ctx.fillStyle = PAL.blockPink;
    for (let y = -90 + (sim.towerScroll % 92); y < h + 92; y += 92) {
      ctx.globalAlpha = 0.5;
      ctx.fillRect(Math.round(roadL()) - 5, Math.round(y), 3, 16);
      ctx.fillRect(Math.round(roadR()) + 2, Math.round(y), 3, 16);
      ctx.globalAlpha = 1;
    }
  }

  function panel(x: number, y: number, w: number, h: number, fill: string, border = PAL.outline) {
    ctx.fillStyle = border;
    ctx.fillRect(Math.round(x), Math.round(y) + 4, Math.round(w), Math.round(h)); // drop
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    ctx.fillStyle = fill;
    ctx.fillRect(Math.round(x) + 3, Math.round(y) + 3, Math.round(w) - 6, Math.round(h) - 6);
    ctx.fillStyle = "rgba(255,255,255,0.25)";
    ctx.fillRect(Math.round(x) + 3, Math.round(y) + 3, Math.round(w) - 6, 2);
  }

  function pixelText(
    text: string,
    x: number,
    y: number,
    size: number,
    color: string,
    cjk = false,
    outline = true,
    align: CanvasTextAlign = "center"
  ) {
    ctx.font = `700 ${Math.round(size)}px ${cjk ? cjkFont : displayFont}`;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    if (outline) {
      ctx.fillStyle = PAL.outline;
      for (const [ox, oy] of [
        [-2, 0],
        [2, 0],
        [0, -2],
        [0, 2],
      ]) {
        ctx.fillText(text, Math.round(x) + ox, Math.round(y) + oy);
      }
    }
    ctx.fillStyle = color;
    ctx.fillText(text, Math.round(x), Math.round(y));
  }

  function fitSize(text: string, maxWidth: number, base: number, cjk: boolean): number {
    let size = base;
    while (size > 10) {
      ctx.font = `700 ${Math.round(size)}px ${cjk ? cjkFont : displayFont}`;
      if (ctx.measureText(text).width <= maxWidth) break;
      size -= 1;
    }
    return size;
  }

  function drawWordGates() {
    for (const g of sim.wordGates) {
      const midGap = 5;
      const lx = roadL() + 4;
      const halfW = roadW() / 2 - midGap - 4;
      const rx = roadL() + roadW() / 2 + midGap;

      const sideFill = (side: "left" | "right", opt: GateOption) => {
        if (!g.resolved) return PAL.blockBlue;
        if (g.chosen === side) return opt.correct ? PAL.good : PAL.bad;
        return PAL.void3;
      };

      // gantry posts + crossbar carrying the word sign
      if (!g.resolved) {
        const signY = g.y - 66;
        ctx.fillStyle = PAL.outline;
        ctx.fillRect(Math.round(roadL()) - 4, Math.round(signY) - 4, 8, 66 + GATE_H);
        ctx.fillRect(Math.round(roadR()) - 4, Math.round(signY) - 4, 8, 66 + GATE_H);
        ctx.fillRect(Math.round(roadL()), Math.round(signY), Math.round(roadW()), 7);
        ctx.fillStyle = PAL.blockLilac;
        ctx.fillRect(Math.round(roadL()) - 2, Math.round(signY) - 2, 4, 62 + GATE_H);
        ctx.fillRect(Math.round(roadR()) - 2, Math.round(signY) - 2, 4, 62 + GATE_H);

        const promptSize = fitSize(g.prompt, roadW() * 0.62, 22, g.promptCjk);
        const panelW = Math.min(roadW() - 30, ctx.measureText(g.prompt).width + 52);
        panel((sim.w - panelW) / 2, signY - 18, panelW, 40, PAL.glassStrong);
        pixelText(g.prompt, sim.w / 2, signY + 3, promptSize, PAL.brandB, g.promptCjk, false);
      }

      for (const side of ["left", "right"] as const) {
        const opt = side === "left" ? g.left : g.right;
        const x = side === "left" ? lx : rx;
        const faded = g.resolved && g.chosen !== side;
        ctx.globalAlpha = faded ? 0.4 : 1;
        panel(x, g.y, halfW, GATE_H, sideFill(side, opt));
        const size = fitSize(opt.label, halfW - 20, 19, opt.cjk);
        pixelText(opt.label, x + halfW / 2, g.y + GATE_H / 2 + 1, size, faded ? PAL.ink : PAL.inkOnBlock, opt.cjk, false);
        ctx.globalAlpha = 1;
      }

      if (!g.resolved && !reduceMotion && Math.floor(sim.now * 2.6) % 2 === 0) {
        ctx.strokeStyle = PAL.brandB;
        ctx.lineWidth = 2;
        ctx.strokeRect(Math.round(lx) + 1, Math.round(g.y) + 1, Math.round(halfW) - 2, GATE_H - 2);
        ctx.strokeRect(Math.round(rx) + 1, Math.round(g.y) + 1, Math.round(halfW) - 2, GATE_H - 2);
      }
      if (g.flash > 0) {
        ctx.globalAlpha = g.flash * 0.5;
        ctx.fillStyle = g.chosen && (g.chosen === "left" ? g.left : g.right).correct ? PAL.good : PAL.bad;
        ctx.fillRect(Math.round(roadL()), Math.round(g.y) - 6, Math.round(roadW()), GATE_H + 12);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawCrates() {
    for (const crate of sim.crates) {
      const cw = 12 * CRATE_SCALE;
      const ch = 10 * CRATE_SCALE;
      shadow(crate.x, crate.y + ch / 2, cw * 0.7);
      ctx.drawImage(crateSprite, Math.round(crate.x - cw / 2), Math.round(crate.y - ch / 2), cw, ch);
      const shots = clamp(Math.ceil(crate.hp / dmgScale()), 1, 99);
      pixelText(String(shots), crate.x, crate.y - ch / 2 - 12, 16, PAL.brandB);
      // little pulse so it reads as a pickup
      if (!reduceMotion && Math.floor(sim.now * 3) % 2 === 0) {
        ctx.strokeStyle = PAL.brandB;
        ctx.lineWidth = 2;
        ctx.strokeRect(Math.round(crate.x - cw / 2) - 3, Math.round(crate.y - ch / 2) - 3, cw + 6, ch + 6);
      }
    }
  }

  function walkFrame(seed: number): boolean {
    return Math.floor(sim.now * 8 + seed) % 2 === 0;
  }

  function drawEnemies() {
    const sorted = [...sim.enemies].sort((a, b) => a.y - b.y);
    for (const e of sorted) {
      const scale = e.variant === 2 ? BOSS_SCALE : e.variant === 1 ? BRUTE_SCALE : GRUNT_SCALE;
      const rows = e.variant === 2 ? 13 : 11;
      const spr = walkFrame(e.id) ? (e.variant === 2 ? bossA : enemyA) : e.variant === 2 ? bossB : enemyB;
      const ew = 12 * scale;
      const eh = rows * scale;
      shadow(e.x, e.y + eh / 2, ew * 0.66);
      ctx.drawImage(spr, Math.round(e.x - ew / 2), Math.round(e.y - eh / 2), ew, eh);
      if (e.hitFlash > 0) {
        ctx.globalAlpha = e.hitFlash * 6;
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(e.x - ew / 2), Math.round(e.y - eh / 2), ew, eh);
        ctx.globalAlpha = 1;
      }
      if (e.variant > 0) {
        const ratio = clamp(e.hp / e.maxHp, 0, 1);
        ctx.fillStyle = PAL.outline;
        ctx.fillRect(Math.round(e.x - ew / 2), Math.round(e.y + eh / 2 + 3), ew, 6);
        ctx.fillStyle = e.variant === 2 ? PAL.brandB : PAL.bad;
        ctx.fillRect(Math.round(e.x - ew / 2) + 1, Math.round(e.y + eh / 2 + 4), Math.round((ew - 2) * ratio), 4);
      }
    }
  }

  function drawWall() {
    const wall = sim.wall;
    if (!wall) return;
    const ew = 12 * WALL_SCALE;
    const eh = 11 * WALL_SCALE;
    const perRow = Math.max(4, Math.floor(roadW() / (ew + 6)));
    const sprites = Math.min(40, wall.count);
    const rows = Math.ceil(sprites / perRow);
    let i = 0;
    for (let r = rows - 1; r >= 0; r--) {
      const inRow = Math.min(perRow, sprites - r * perRow);
      for (let c = 0; c < inRow; c++) {
        const jx = wall.jitter[(r * perRow + c) % wall.jitter.length];
        const x = roadL() + (roadW() / (inRow + 1)) * (c + 1) + jx;
        const y = wall.y + r * (eh * 0.62);
        ctx.drawImage(walkFrame(i) ? enemyA : enemyB, Math.round(x - ew / 2), Math.round(y - eh / 2), ew, eh);
        i++;
      }
    }
    const label = String(wall.count);
    const pw = Math.max(72, label.length * 20 + 34);
    panel(sim.w / 2 - pw / 2, wall.y - eh - 30, pw, 38, PAL.blockCoral);
    pixelText(label, sim.w / 2, wall.y - eh - 10, 22, PAL.inkOnBlock, false, false);
  }

  function drawGems() {
    for (const gem of sim.gems2) {
      const s = 3.6;
      ctx.drawImage(
        gemSprite,
        Math.round(gem.x - 3.5 * s),
        Math.round(gem.y - 3.5 * s + Math.sin(sim.now * 6) * 3),
        7 * s,
        7 * s
      );
    }
  }

  function drawCrowd() {
    const rendered = renderedCount();
    const cy = crowdY();
    const order = SLOTS.slice(0, rendered)
      .map((slot, i) => ({ slot, i }))
      .sort((a, b) => a.slot.y - b.slot.y);
    shadow(sim.crowdX, cy + 22, crowdRadius() * 1.7);
    for (const { slot, i } of order) {
      const scale = i === 0 ? ALLY_SCALE * 1.15 : ALLY_SCALE;
      const pw = 12 * scale;
      const ph = 11 * scale;
      const bob = Math.sin(sim.now * 9 + i * 1.7) * 2;
      const x = sim.crowdX + slot.x;
      const y = cy + slot.y * 0.72 + bob;
      ctx.drawImage(walkFrame(i) ? allyA : allyB, Math.round(x - pw / 2), Math.round(y - ph / 2), pw, ph);
    }
    // count chip under the horde
    const label = String(sim.army);
    const pw2 = Math.max(52, label.length * 16 + 26);
    panel(sim.crowdX - pw2 / 2, cy + crowdRadius() * 0.72 + 12, pw2, 30, PAL.glassStrong);
    pixelText(label, sim.crowdX, cy + crowdRadius() * 0.72 + 28, 17, PAL.brandC, false, false);
    // muzzle flashes
    ctx.fillStyle = PAL.brandB;
    for (const m of sim.muzzles) {
      ctx.fillRect(Math.round(m.x) - 1, Math.round(m.y) - 5, 3, 10);
      ctx.fillRect(Math.round(m.x) - 5, Math.round(m.y) - 1, 11, 3);
    }
  }

  function drawBullets() {
    for (const b of sim.bullets) {
      const color = sim.fever > 0 ? [PAL.brandA, PAL.brandB, PAL.brandC][b.tint] : PAL.brandB;
      ctx.fillStyle = color;
      ctx.fillRect(Math.round(b.x) - 1, Math.round(b.y) - 5, 3, 10);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(Math.round(b.x), Math.round(b.y) - 3, 1, 5);
    }
  }

  function drawParticles() {
    for (const p of sim.particles) {
      ctx.globalAlpha = clamp(p.life * 2.2, 0, 1);
      ctx.fillStyle = p.color;
      const s = Math.max(1, p.size * p.life * 2);
      ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(s), Math.round(s));
    }
    ctx.globalAlpha = 1;
  }

  function drawFloaters() {
    for (const f of sim.floaters) {
      ctx.globalAlpha = clamp(f.life * 1.6, 0, 1);
      pixelText(f.text, f.x, f.y, f.big ? 20 : 15, f.color);
      ctx.globalAlpha = 1;
    }
  }

  function drawEcho() {
    const e = sim.echo;
    if (!e) return;
    ctx.globalAlpha = clamp(e.life, 0, 1);
    const text = `${e.prompt} → ${e.picked}`;
    const size = fitSize(text, sim.w * 0.7, 15, e.promptCjk || e.pickedCjk);
    const pw = clamp(ctx.measureText(text).width + 60, 150, sim.w - 24);
    const y = 52;
    panel(sim.w / 2 - pw / 2, y, pw, 44, PAL.glassStrong, e.ok ? PAL.good : PAL.bad);
    pixelText(text, sim.w / 2, y + 16, size, e.ok ? PAL.good : PAL.bad, e.promptCjk || e.pickedCjk, false);
    pixelText(e.modifier, sim.w / 2, y + 33, 12, e.ok ? PAL.brandC : PAL.bad, false, false);
    ctx.globalAlpha = 1;
  }

  function shadow(x: number, y: number, w: number) {
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = PAL.outline;
    ctx.fillRect(Math.round(x - w / 2), Math.round(y), Math.round(w), 4);
    ctx.globalAlpha = 1;
  }
}

/* ── canvas-independent helpers ───────────────────────────── */

/** read the real font-family behind a utility class so canvas text matches the app */
function resolveFontFamily(className: string): string {
  const el = document.createElement("span");
  el.className = className;
  el.style.position = "absolute";
  el.style.visibility = "hidden";
  el.textContent = "x";
  document.body.appendChild(el);
  const family = getComputedStyle(el).fontFamily;
  el.remove();
  return family || "monospace";
}

/** bake a char-grid sprite to an offscreen canvas (1 art px = 1 canvas px) */
function bakeSprite(grid: string[], colors: Record<string, string>): HTMLCanvasElement {
  const off = document.createElement("canvas");
  off.width = grid[0].length;
  off.height = grid.length;
  const octx = off.getContext("2d");
  if (octx) {
    grid.forEach((row, y) => {
      row.split("").forEach((ch, x) => {
        const color = colors[ch];
        if (!color) return;
        octx.fillStyle = color;
        octx.fillRect(x, y, 1, 1);
      });
    });
  }
  return off;
}
