/**
 * Pip Gacha — the capsule-machine reward engine.
 *
 * Coins come from finished runs and correct reviews (see store.ts); one
 * crank costs PULL_COST and always pays out a sticker. Duplicates convert
 * to XP by rarity, and the album's empty slots do the "gotta fill it" work.
 */

export type Rarity = "common" | "rare" | "epic" | "legendary";

export const PULL_COST = 50;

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

export const STICKERS: Sticker[] = [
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

export function stickerById(id: string): Sticker | undefined {
  return STICKERS.find((s) => s.id === id);
}

/** weighted rarity roll, then a uniform pick inside that rarity */
export function rollSticker(rand: () => number = Math.random): Sticker {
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
  const pool = STICKERS.filter((s) => s.rarity === rarity);
  return pool[Math.floor(rand() * pool.length)];
}

export function albumProgress(owned: Record<string, number>): { owned: number; total: number } {
  return { owned: STICKERS.filter((s) => (owned[s.id] ?? 0) > 0).length, total: STICKERS.length };
}
