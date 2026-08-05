/**
 * Pip Gacha — the capsule-machine reward engine.
 *
 * Coins come from finished runs and correct reviews (see store.ts).
 * The gacha corner holds several machines, one per sticker collection:
 * finish a collection (own every sticker at least once) and the next
 * machine powers on. No sticker ever drops past MAX_COPIES — once you
 * hold 4 of something the machine rerolls it away, so a collection can
 * never stall on a stubborn duplicate.
 */

export type Rarity = "common" | "rare" | "epic" | "legendary";

export const PULL_COST = 50;
/** hard duplicate ceiling — at 4 copies a sticker leaves the drop pool */
export const MAX_COPIES = 4;

export const RARITY: Record<Rarity, { label: string; weight: number; dupXp: number; color: string }> = {
  common: { label: "COMMON", weight: 60, dupXp: 8, color: "var(--block-blue)" },
  rare: { label: "RARE", weight: 27, dupXp: 20, color: "var(--block-mint)" },
  epic: { label: "EPIC", weight: 10, dupXp: 45, color: "var(--block-lilac)" },
  legendary: { label: "LEGENDARY", weight: 3, dupXp: 100, color: "var(--brand-b)" },
};

export interface Sticker {
  id: string;
  name: string;
  emoji: string;
  rarity: Rarity;
}

export interface GachaCollection {
  id: string;
  /** collection name (the album) */
  name: string;
  /** machine cabinet name */
  machine: string;
  emoji: string;
  blurb: string;
  /** coin cost per crank */
  cost: number;
  /** machine body block color */
  block: "pink" | "yellow" | "blue" | "coral" | "lilac" | "mint";
  stickers: Sticker[];
}

/* ── collection 1 · Pip Life (the original album) ───────────── */

const PIP_LIFE: Sticker[] = [
  // commons — everyday Pip life
  { id: "onigiri", name: "Snack Break", emoji: "🍙", rarity: "common" },
  { id: "croissant", name: "Le Croissant", emoji: "🥐", rarity: "common" },
  { id: "dumpling", name: "Dumpling Day", emoji: "🥟", rarity: "common" },
  { id: "pencil", name: "Study Buddy", emoji: "✏️", rarity: "common" },
  { id: "backpack", name: "Field Trip", emoji: "🎒", rarity: "common" },
  { id: "umbrella", name: "Rainy Run", emoji: "☂️", rarity: "common" },
  { id: "bicycle", name: "Commuter Pip", emoji: "🚲", rarity: "common" },
  { id: "cassette", name: "Mixtape", emoji: "📼", rarity: "common" },
  { id: "plant", name: "Desk Plant", emoji: "🪴", rarity: "common" },
  { id: "socks", name: "Lucky Socks", emoji: "🧦", rarity: "common" },
  // rares — arcade energy
  { id: "joystick", name: "Arcade Rat", emoji: "🕹️", rarity: "rare" },
  { id: "boombox", name: "Boombox Pip", emoji: "📻", rarity: "rare" },
  { id: "skateboard", name: "Kickflip", emoji: "🛹", rarity: "rare" },
  { id: "sushi", name: "Omakase", emoji: "🍣", rarity: "rare" },
  { id: "lantern", name: "Night Market", emoji: "🏮", rarity: "rare" },
  { id: "cat", name: "Shop Cat", emoji: "🐈", rarity: "rare" },
  { id: "telescope", name: "Stargazer", emoji: "🔭", rarity: "rare" },
  // epics — big moods
  { id: "dragon", name: "Dragon Friend", emoji: "🐉", rarity: "epic" },
  { id: "rocket", name: "To The Moon", emoji: "🚀", rarity: "epic" },
  { id: "crown", name: "Word Royalty", emoji: "👑", rarity: "epic" },
  { id: "ufo", name: "Abducted Pip", emoji: "🛸", rarity: "epic" },
  // legendaries — the chase
  { id: "phoenix", name: "Phoenix Pip", emoji: "🔥", rarity: "legendary" },
  { id: "galaxy", name: "Galaxy Brain", emoji: "🌌", rarity: "legendary" },
  { id: "goldpip", name: "Golden Pip", emoji: "🏆", rarity: "legendary" },
];

/* ── collection 2 · Neon Nights ─────────────────────────────── */

const NEON_NIGHTS: Sticker[] = [
  { id: "na-headphones", name: "Lo-Fi Pip", emoji: "🎧", rarity: "common" },
  { id: "na-slushie", name: "Blue Slushie", emoji: "🥤", rarity: "common" },
  { id: "na-fries", name: "Arcade Fries", emoji: "🍟", rarity: "common" },
  { id: "na-cap", name: "Snapback", emoji: "🧢", rarity: "common" },
  { id: "na-save", name: "Save Point", emoji: "💾", rarity: "common" },
  { id: "na-disco", name: "Disco Nite", emoji: "🪩", rarity: "common" },
  { id: "na-ticket", name: "Ticket Stub", emoji: "🎫", rarity: "common" },
  { id: "na-juice", name: "Juice Break", emoji: "🧃", rarity: "common" },
  { id: "na-8bit", name: "8-Bit Buddy", emoji: "👾", rarity: "rare" },
  { id: "na-roller", name: "Roller Pip", emoji: "🛼", rarity: "rare" },
  { id: "na-bowling", name: "Strike!", emoji: "🎳", rarity: "rare" },
  { id: "na-city", name: "City Glow", emoji: "🌃", rarity: "rare" },
  { id: "na-karaoke", name: "Karaoke Star", emoji: "🎤", rarity: "rare" },
  { id: "na-dart", name: "Bullseye", emoji: "🎯", rarity: "rare" },
  { id: "na-unicorn", name: "Neon Unicorn", emoji: "🦄", rarity: "epic" },
  { id: "na-finale", name: "Grand Finale", emoji: "🎆", rarity: "epic" },
  { id: "na-shades", name: "Too Cool", emoji: "🕶️", rarity: "epic" },
  { id: "na-diamond", name: "Diamond Pip", emoji: "💎", rarity: "legendary" },
  { id: "na-wish", name: "Wish Granted", emoji: "🌠", rarity: "legendary" },
];

/* ── collection 3 · World Tour ──────────────────────────────── */

const WORLD_TOUR: Sticker[] = [
  { id: "wt-baguette", name: "Baguette Run", emoji: "🥖", rarity: "common" },
  { id: "wt-matcha", name: "Matcha Break", emoji: "🍵", rarity: "common" },
  { id: "wt-takeout", name: "Takeout Night", emoji: "🥡", rarity: "common" },
  { id: "wt-koi", name: "Koinobori", emoji: "🎏", rarity: "common" },
  { id: "wt-luggage", name: "Packed Bags", emoji: "🧳", rarity: "common" },
  { id: "wt-map", name: "Paper Map", emoji: "🗺️", rarity: "common" },
  { id: "wt-postcard", name: "Postcard Home", emoji: "📮", rarity: "common" },
  { id: "wt-train", name: "Slow Train", emoji: "🚂", rarity: "common" },
  { id: "wt-tower", name: "Tower Date", emoji: "🗼", rarity: "rare" },
  { id: "wt-torii", name: "Torii Gate", emoji: "⛩️", rarity: "rare" },
  { id: "wt-panda", name: "Panda Nap", emoji: "🐼", rarity: "rare" },
  { id: "wt-cablecar", name: "Cable Car", emoji: "🚠", rarity: "rare" },
  { id: "wt-hanami", name: "Hanami", emoji: "🌸", rarity: "rare" },
  { id: "wt-ramen", name: "Midnight Ramen", emoji: "🍜", rarity: "rare" },
  { id: "wt-peacock", name: "Palace Peacock", emoji: "🦚", rarity: "epic" },
  { id: "wt-dolls", name: "Festival Dolls", emoji: "🎎", rarity: "epic" },
  { id: "wt-summit", name: "Summit Pip", emoji: "🏔️", rarity: "epic" },
  { id: "wt-envelope", name: "Lucky Envelope", emoji: "🧧", rarity: "legendary" },
  { id: "wt-globe", name: "World Wanderer", emoji: "🌏", rarity: "legendary" },
];

/* ── collection 4 · Cosmic Pips ─────────────────────────────── */

const COSMIC_PIPS: Sticker[] = [
  { id: "cp-moon", name: "Moon Nap", emoji: "🌙", rarity: "common" },
  { id: "cp-star", name: "Pocket Star", emoji: "⭐", rarity: "common" },
  { id: "cp-planet", name: "Ring Planet", emoji: "🪐", rarity: "common" },
  { id: "cp-cloud", name: "Cloud Nine", emoji: "☁️", rarity: "common" },
  { id: "cp-orb", name: "Fortune Orb", emoji: "🔮", rarity: "common" },
  { id: "cp-rainbow", name: "Rainbow Road", emoji: "🌈", rarity: "common" },
  { id: "cp-eclipse", name: "Eclipse", emoji: "🌒", rarity: "rare" },
  { id: "cp-satellite", name: "Satellite Pip", emoji: "🛰️", rarity: "rare" },
  { id: "cp-storm", name: "Star Storm", emoji: "🌪️", rarity: "rare" },
  { id: "cp-alien", name: "New Friend", emoji: "👽", rarity: "rare" },
  { id: "cp-void", name: "Pocket Void", emoji: "🕳️", rarity: "rare" },
  { id: "cp-eye", name: "Cosmic Eye", emoji: "🧿", rarity: "epic" },
  { id: "cp-swan", name: "Stellar Swan", emoji: "🦢", rarity: "epic" },
  { id: "cp-forge", name: "Sky Forge", emoji: "⚡", rarity: "epic" },
  { id: "cp-solar", name: "Solar Crown", emoji: "🌞", rarity: "legendary" },
  { id: "cp-wings", name: "Comet Wings", emoji: "🪽", rarity: "legendary" },
];

export const COLLECTIONS: GachaCollection[] = [
  {
    id: "pip-life",
    name: "Pip Life",
    machine: "PIP GACHA",
    emoji: "🎰",
    blurb: "Everyday Pip treasures — the album that starts it all.",
    cost: 50,
    block: "coral",
    stickers: PIP_LIFE,
  },
  {
    id: "neon-nights",
    name: "Neon Nights",
    machine: "NEON GACHA",
    emoji: "🌃",
    blurb: "After-dark arcade legends. Powers on when Pip Life is complete.",
    cost: 75,
    block: "lilac",
    stickers: NEON_NIGHTS,
  },
  {
    id: "world-tour",
    name: "World Tour",
    machine: "VOYAGE GACHA",
    emoji: "🧳",
    blurb: "Souvenirs from everywhere words can take you.",
    cost: 100,
    block: "blue",
    stickers: WORLD_TOUR,
  },
  {
    id: "cosmic-pips",
    name: "Cosmic Pips",
    machine: "COSMO GACHA",
    emoji: "🪐",
    blurb: "The final frontier of the sticker universe.",
    cost: 125,
    block: "yellow",
    stickers: COSMIC_PIPS,
  },
];

/** every sticker across every collection (ids are globally unique) */
export const STICKERS: Sticker[] = COLLECTIONS.flatMap((c) => c.stickers);

export function collectionById(id: string): GachaCollection | undefined {
  return COLLECTIONS.find((c) => c.id === id);
}

export function stickerById(id: string): Sticker | undefined {
  return STICKERS.find((s) => s.id === id);
}

export function collectionOf(stickerId: string): GachaCollection | undefined {
  return COLLECTIONS.find((c) => c.stickers.some((s) => s.id === stickerId));
}

/** a collection counts as complete once every sticker is owned at least once */
export function collectionComplete(c: GachaCollection, owned: Record<string, number>): boolean {
  return c.stickers.every((s) => (owned[s.id] ?? 0) > 0);
}

/** every sticker at the duplicate ceiling — the machine is truly emptied */
export function collectionMaxed(c: GachaCollection, owned: Record<string, number>): boolean {
  return c.stickers.every((s) => (owned[s.id] ?? 0) >= MAX_COPIES);
}

/** machines power on in order: each needs the previous album completed */
export function unlockedCollections(owned: Record<string, number>): GachaCollection[] {
  const out: GachaCollection[] = [];
  for (const c of COLLECTIONS) {
    out.push(c);
    if (!collectionComplete(c, owned)) break;
  }
  return out;
}

export function isCollectionUnlocked(id: string, owned: Record<string, number>): boolean {
  return unlockedCollections(owned).some((c) => c.id === id);
}

/**
 * One crank inside a specific machine. Weighted rarity roll, then a pick
 * among that rarity's stickers still under MAX_COPIES. If a whole rarity
 * is capped the roll falls through to every non-capped sticker (weighted
 * by rarity), so duplicates past 4× simply cannot happen. Returns null
 * only when the entire collection is maxed out.
 */
export function rollStickerIn(
  c: GachaCollection,
  owned: Record<string, number>,
  rand: () => number = Math.random
): Sticker | null {
  const under = (s: Sticker) => (owned[s.id] ?? 0) < MAX_COPIES;

  const total = Object.values(RARITY).reduce((n, r) => n + r.weight, 0);
  let roll = rand() * total;
  let rarity: Rarity = "common";
  for (const [key, r] of Object.entries(RARITY) as [Rarity, (typeof RARITY)[Rarity]][]) {
    roll -= r.weight;
    if (roll <= 0) {
      rarity = key;
      break;
    }
  }

  let pool = c.stickers.filter((s) => s.rarity === rarity && under(s));
  if (pool.length === 0) {
    // reroll: spread across everything still collectable, rarity-weighted
    const open = c.stickers.filter(under);
    if (open.length === 0) return null;
    const weightTotal = open.reduce((n, s) => n + RARITY[s.rarity].weight, 0);
    let r2 = rand() * weightTotal;
    for (const s of open) {
      r2 -= RARITY[s.rarity].weight;
      if (r2 <= 0) return s;
    }
    return open[open.length - 1];
  }
  return pool[Math.floor(rand() * pool.length)];
}

/** overall album progress across every collection (games-hub tile) */
export function albumProgress(owned: Record<string, number>): { owned: number; total: number } {
  return { owned: STICKERS.filter((s) => (owned[s.id] ?? 0) > 0).length, total: STICKERS.length };
}

/** progress within one collection */
export function collectionProgress(
  c: GachaCollection,
  owned: Record<string, number>
): { owned: number; total: number; copies: number } {
  let have = 0;
  let copies = 0;
  for (const s of c.stickers) {
    const n = owned[s.id] ?? 0;
    if (n > 0) have++;
    copies += n;
  }
  return { owned: have, total: c.stickers.length, copies };
}
