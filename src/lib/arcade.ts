import { GameScore } from "./types";
import { hashSeed, mulberry32, shuffled, todayKey } from "./random";

/**
 * Arcade meta layer: the game registry, the rank ladder, the daily
 * featured cabinet and the daily quest board. Everything seeded off
 * todayKey() so the whole arcade agrees on "today" without any server.
 */

export type GameId = GameScore["game"];

export interface ArcadeGameMeta {
  id: GameId;
  href: string;
  emoji: string;
  title: string;
  /** hub card copy */
  blurb: string;
  /** one-liner for compact spots (featured banner) */
  hook: string;
  block: "pink" | "yellow" | "blue" | "coral" | "lilac" | "mint";
  isNew?: boolean;
}

export const ARCADE_GAMES: ArcadeGameMeta[] = [
  {
    id: "tower",
    href: "/games/tower",
    emoji: "🗼",
    title: "Tower Stack",
    blurb: "Isometric 3D stacker — the slab keeps gliding, press the right word to drop it. Speed climbs with every layer.",
    hook: "Stack it to the stars",
    block: "blue",
  },
  {
    id: "army",
    href: "/games/army",
    emoji: "⚔️",
    title: "Word Army",
    blurb: "3D runner road — drag your crowd into the right gate of three. Correct ×2, wrong −half, boss wall at the end.",
    hook: "Double your crowd, smash the wall",
    block: "lilac",
  },
  {
    id: "blitz",
    href: "/games/blitz",
    emoji: "⚡",
    title: "Word Blitz",
    blurb: "60 seconds, all gas. Chain correct answers into combo multipliers and ignite FEVER MODE for double points.",
    hook: "60 seconds of pure combo",
    block: "yellow",
    isNew: true,
  },
  {
    id: "whack",
    href: "/games/whack",
    emoji: "🔨",
    title: "Whack-a-Word",
    blurb: "Pips pop up fast and duck faster — bonk the right word for combo gold, 8 straight sets the board ON FIRE. Only wrong bonks cost hearts.",
    hook: "Bonk the right Pip",
    block: "pink",
    isNew: true,
  },
  {
    id: "meteor",
    href: "/games/meteor",
    emoji: "☄️",
    title: "Meteor Guard",
    blurb: "Word-meteors rain on Pip City. Zap them with the right translation — the higher the zap, the fatter the bonus. 3 shields.",
    hook: "Defend Pip City",
    block: "coral",
    isNew: true,
  },
  {
    id: "pairs",
    href: "/games/pairs",
    emoji: "🧠",
    title: "Pair Quest",
    blurb: "Memory flip — words on one card, meanings on another. You get one 2-second peek, then it's all brain. Chain matches for combo gold.",
    hook: "Peek. Memorize. Match.",
    block: "mint",
    isNew: true,
  },
  {
    id: "spell",
    href: "/games/spell",
    emoji: "🔤",
    title: "Spell Forge",
    blurb: "Forge words tile by tile — letters, kana or hanzi with sneaky decoys mixed in. Fast forging pays speed gold.",
    hook: "Forge words from raw tiles",
    block: "blue",
    isNew: true,
  },
  {
    id: "ninja",
    href: "/games/ninja",
    emoji: "🥷",
    title: "Word Ninja",
    blurb: "Words fly, the target changes every 6 seconds — slash only the ones that match. Wrong slash costs a heart. Endless.",
    hook: "Slash only the matching words",
    block: "coral",
    isNew: true,
  },
  {
    id: "drop",
    href: "/games/drop",
    emoji: "🫧",
    title: "Word Drop",
    blurb: "Physics jar — drop word bubbles onto their translations to merge them gold. Chain merges before the jar overflows.",
    hook: "Merge words in the jar",
    block: "yellow",
    isNew: true,
  },
  {
    id: "horde",
    href: "/games/horde",
    emoji: "🪖",
    title: "Horde Rush",
    blurb: "Mob-control bridge rush — steer your Pip horde through the right word gate. The WALL at each stage end forgives exactly one miss; shoot gun crates and crowned brutes between gates.",
    hook: "Grow the horde, crush the wall",
    block: "mint",
    isNew: true,
  },
  {
    id: "cannon",
    href: "/games/cannon",
    emoji: "💥",
    title: "Lexi Blaster",
    blurb: "Infinite word shooter — steer the Lexi Cannon, melt enemy rows, break the right translation gates and build a Pip army for escalating bosses.",
    hook: "Blast, multiply, survive",
    block: "lilac",
    isNew: true,
  },
];

export function gameMeta(id: GameId): ArcadeGameMeta {
  return ARCADE_GAMES.find((g) => g.id === id) ?? ARCADE_GAMES[0];
}

/* ── rank ladder ────────────────────────────────────────────── */

export interface ArcadeRank {
  at: number;
  title: string;
  emoji: string;
}

export const RANKS: ArcadeRank[] = [
  { at: 0, title: "WOODEN TOKEN", emoji: "🪙" },
  { at: 250, title: "BRONZE CABINET", emoji: "🕹️" },
  { at: 750, title: "SILVER JOYSTICK", emoji: "🎮" },
  { at: 1800, title: "GOLD CHAMPION", emoji: "🏆" },
  { at: 4000, title: "NEON LEGEND", emoji: "🌟" },
  { at: 8000, title: "PIXEL DEITY", emoji: "👾" },
];

export function totalArcadePoints(scores: GameScore[]): number {
  return scores.reduce((a, s) => a + s.score, 0);
}

export function arcadeRank(points: number): {
  rank: ArcadeRank;
  next: ArcadeRank | null;
  /** 0..1 toward the next rank (1 at max rank) */
  progress: number;
} {
  let idx = 0;
  for (let i = 0; i < RANKS.length; i++) if (points >= RANKS[i].at) idx = i;
  const rank = RANKS[idx];
  const next = RANKS[idx + 1] ?? null;
  const progress = next ? (points - rank.at) / (next.at - rank.at) : 1;
  return { rank, next, progress };
}

/* ── featured cabinet of the day ────────────────────────────── */

export function featuredGame(day = todayKey()): ArcadeGameMeta {
  const rand = mulberry32(hashSeed(`featured-${day}`));
  return ARCADE_GAMES[Math.floor(rand() * ARCADE_GAMES.length)];
}

/* ── daily quests ───────────────────────────────────────────── */

export interface QuestCtx {
  /** runs recorded today (any game, any language) */
  todayScores: GameScore[];
  todayXp: number;
  featured: GameId;
}

export interface Quest {
  id: string;
  icon: string;
  title: string;
  xp: number;
  target: number;
  progress: (ctx: QuestCtx) => number;
}

const QUEST_POOL: Quest[] = [
  {
    id: "warmup",
    icon: "🎟️",
    title: "Feed the machines — finish 2 runs",
    xp: 30,
    target: 2,
    progress: (c) => c.todayScores.length,
  },
  {
    id: "variety",
    icon: "🎪",
    title: "Play 3 different games",
    xp: 45,
    target: 3,
    progress: (c) => new Set(c.todayScores.map((s) => s.game)).size,
  },
  {
    id: "score150",
    icon: "💥",
    title: "Score 150+ in a single run",
    xp: 35,
    target: 1,
    progress: (c) => (c.todayScores.some((s) => s.score >= 150) ? 1 : 0),
  },
  {
    id: "score400",
    icon: "🚀",
    title: "Score 400+ in a single run",
    xp: 60,
    target: 1,
    progress: (c) => (c.todayScores.some((s) => s.score >= 400) ? 1 : 0),
  },
  {
    id: "points600",
    icon: "🏅",
    title: "Rack up 600 arcade points today",
    xp: 50,
    target: 600,
    progress: (c) => c.todayScores.reduce((a, s) => a + s.score, 0),
  },
  {
    id: "marathon",
    icon: "🔥",
    title: "Finish 5 runs today",
    xp: 55,
    target: 5,
    progress: (c) => c.todayScores.length,
  },
];

/** the featured-game quest is always on the board; 2 more rotate in */
export function dailyQuests(day = todayKey()): Quest[] {
  const featured = featuredGame(day);
  const featuredQuest: Quest = {
    id: "featured",
    icon: "⭐",
    title: `Play today's featured game — ${featured.title}`,
    xp: 40,
    target: 1,
    progress: (c) => (c.todayScores.some((s) => s.game === c.featured) ? 1 : 0),
  };
  const rand = mulberry32(hashSeed(`quests-${day}`));
  const extras = shuffled(QUEST_POOL, rand).slice(0, 2);
  return [featuredQuest, ...extras];
}

/** scores recorded today (compares calendar day in local time) */
export function scoresToday(scores: GameScore[], day = todayKey()): GameScore[] {
  return scores.filter((s) => todayKey(new Date(s.at)) === day);
}
