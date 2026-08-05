import { GameId, ARCADE_GAMES } from "./arcade";
import { Language, LevelProgress } from "./types";
import { hashSeed, mulberry32, shuffled } from "./random";

/**
 * The Level Map — a second, finite track through the arcade.
 *
 * Free play stays untouched; the map runs in parallel. Every collected
 * word opens LEVELS_PER_WORD new nodes, and each node is one of the
 * existing games played as a short, finite challenge: reach the target
 * score for 1★, higher cuts for 2★/3★ — hitting the 3★ score ends the
 * run on the spot, so a level never drags.
 *
 * Nodes are strictly sequential (beat node N to try N+1) *and* gated by
 * collection size, so the map itself keeps asking for the next word —
 * that pull is the whole motivation loop.
 *
 * Everything here is deterministic per language so the map never
 * reshuffles under a player's feet.
 */

export const LEVELS_PER_WORD = 5;
/** the very first node asks for this many collected words */
export const FIRST_WORD_GATE = 3;
/** nodes per world — one world = 3 fresh words, and one difficulty tier */
export const WORLD_SIZE = 15;

export interface LevelSpec {
  /** 0-based node index within the language's map */
  index: number;
  game: GameId;
  /** collected words required before this node opens */
  wordGate: number;
  /** difficulty tier == world number (0-based) */
  tier: number;
  /** score for 1★ (clears the node) */
  target: number;
  /** score for 2★ */
  star2: number;
  /** score for 3★ — in a challenge run the game ends instantly here */
  star3: number;
}

export type LevelNodeState = "done" | "open" | "word-locked" | "locked";

/* ── tuning ─────────────────────────────────────────────────────
   Base 1★ target and per-tier increment for each cabinet,
   calibrated against each game's native scoring:
   tower ~10-45/drop (casual run 80-250) · blitz ~10-50/answer
   (casual 300-600) · whack ~12-60/bonk (casual 250-500/min) ·
   meteor ~20-60/zap (casual 250-450) · pairs 20+10/combo per match,
   board grows with the collection (3-pair board maxes ~170) ·
   spell ~55-105/word (casual 350-600/shift). */
const TUNING: Record<GameId, { base: number; inc: number }> = {
  tower: { base: 70, inc: 25 }, // ~10-45/drop · casual run 80-250
  army: { base: 16, inc: 0 }, // unused — army uses the power-of-two table below
  blitz: { base: 120, inc: 45 }, // ~10-50/answer · casual 300-600/min
  whack: { base: 100, inc: 40 }, // ~12-60/bonk · casual 250-500/min
  meteor: { base: 90, inc: 35 }, // ~20-60/zap · casual 250-450/run
  pairs: { base: 60, inc: 20 }, // 20+10/combo per match · small boards max ~170
  spell: { base: 90, inc: 35 }, // ~55-105/word · casual 350-600/shift
  ninja: { base: 120, inc: 45 }, // ~10-20/slice · casual 150-450/min
  drop: { base: 80, inc: 30 }, // ~20-30/merge · casual 100-400/min
  horde: { base: 800, inc: 300 }, // ~150-600/gate + kills · casual 1000-3500/min
  cannon: { base: 1200, inc: 400 }, // ~120-360/gate + heavy ambient · casual 1500-4500/min
};

const STAR2_MULT = 1.45;
const STAR3_MULT = 2.0;

/** Word Army's score is the peak crowd, which is always a power of two
    (start 1, ×2 per correct gate, cap 512) — so its star cuts must be
    exact powers of two, stepping up every second tier. */
const ARMY_TARGETS: [number, number, number][] = [
  [8, 16, 32],
  [16, 32, 64],
  [32, 64, 128],
  [64, 128, 256],
  [128, 256, 512],
];

/** words needed before node `index` opens */
export function wordGate(index: number): number {
  return Math.floor(index / LEVELS_PER_WORD) + FIRST_WORD_GATE;
}

/** total nodes a language's map can ever grow to, given its vocab size */
export function levelCount(vocabTotal: number): number {
  if (vocabTotal < FIRST_WORD_GATE) return 0;
  return (vocabTotal - FIRST_WORD_GATE + 1) * LEVELS_PER_WORD;
}

/** deterministic cabinet for a node: seeded ring-shuffles of all games,
    so every stretch of 11 nodes visits every cabinet exactly once */
export function levelGame(lang: Language, index: number): GameId {
  const games = ARCADE_GAMES.map((g) => g.id);
  const ring = Math.floor(index / games.length);
  const order = shuffled(games, mulberry32(hashSeed(`levelmap-${lang}-${ring}`)));
  return order[index % games.length];
}

export function levelSpec(lang: Language, index: number): LevelSpec {
  const game = levelGame(lang, index);
  const tier = Math.floor(index / WORLD_SIZE);
  const base = { index, game, wordGate: wordGate(index), tier };

  if (game === "army") {
    const [target, star2, star3] = ARMY_TARGETS[Math.min(ARMY_TARGETS.length - 1, Math.floor(tier / 2))];
    return { ...base, target, star2, star3 };
  }

  const t = TUNING[game];
  const target = t.base + t.inc * tier;
  return {
    ...base,
    target,
    star2: Math.round(target * STAR2_MULT),
    star3: Math.round(target * STAR3_MULT),
  };
}

export function starsFor(spec: LevelSpec, score: number): 0 | 1 | 2 | 3 {
  if (score >= spec.star3) return 3;
  if (score >= spec.star2) return 2;
  if (score >= spec.target) return 1;
  return 0;
}

/** payout per star, scaled by tier; paid on the star-delta when a node improves */
export function starReward(tier: number): { coins: number; xp: number } {
  return { coins: 10 + tier * 2, xp: 15 + tier * 3 };
}

export function nodeState(
  index: number,
  levels: Record<number, LevelProgress> | undefined,
  collected: number
): LevelNodeState {
  const cleared = (i: number) => (levels?.[i]?.stars ?? 0) >= 1;
  if (cleared(index)) return "done";
  const prevDone = index === 0 || cleared(index - 1);
  if (!prevDone) return "locked";
  return collected >= wordGate(index) ? "open" : "word-locked";
}

/** the frontier: first uncleared node (== the only "open"/"word-locked" node) */
export function frontierIndex(levels: Record<number, LevelProgress> | undefined): number {
  let i = 0;
  while ((levels?.[i]?.stars ?? 0) >= 1) i++;
  return i;
}

export interface MapSummary {
  /** first uncleared node */
  next: number;
  nextState: LevelNodeState;
  /** words still to collect before `next` opens (0 when playable) */
  wordsNeeded: number;
  cleared: number;
  stars: number;
  /** nodes currently reachable with today's collection */
  reachable: number;
  total: number;
}

export function mapSummary(
  levels: Record<number, LevelProgress> | undefined,
  collected: number,
  vocabTotal: number
): MapSummary {
  const next = frontierIndex(levels);
  const total = levelCount(vocabTotal);
  let stars = 0;
  for (const p of Object.values(levels ?? {})) stars += p.stars;
  const reachable = Math.max(0, Math.min(total, (collected - FIRST_WORD_GATE + 1) * LEVELS_PER_WORD));
  return {
    next,
    nextState: nodeState(next, levels, collected),
    wordsNeeded: Math.max(0, wordGate(next) - collected),
    cleared: next,
    stars,
    reachable,
    total,
  };
}

/* ── worlds ─────────────────────────────────────────────────── */

const WORLD_NAMES = [
  "The Corner Shop",
  "Paper Lane",
  "Bubble Alley",
  "The Night Market",
  "Neon Arcade",
  "Cloud Terrace",
  "The Old Library",
  "Harbor Lights",
  "Star Bazaar",
  "The Moon Mall",
];
const WORLD_BLOCKS = ["pink", "yellow", "blue", "coral", "lilac", "mint"] as const;

export function worldMeta(tier: number): { name: string; block: (typeof WORLD_BLOCKS)[number] } {
  const lap = Math.floor(tier / WORLD_NAMES.length);
  const name = WORLD_NAMES[tier % WORLD_NAMES.length] + (lap > 0 ? ` ${"I".repeat(lap + 1)}` : "");
  return { name, block: WORLD_BLOCKS[tier % WORLD_BLOCKS.length] };
}

/** where to play a node */
export function challengeHref(lang: Language, index: number): string {
  return `/games/${levelGame(lang, index)}?level=${index}`;
}
