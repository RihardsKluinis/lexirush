import type { DayStats } from "./store";
import type { UserProfile } from "./types";
import { todayKey } from "./random";

/**
 * Cozy streaks — visible, lovely, never guilt-tripping.
 *
 * - The flame grows through stages instead of shouting numbers.
 * - Milestone chests pay coins + XP when a streak reaches them.
 * - Grace: one quiet day per week is quietly forgiven — the streak
 *   holds, the calendar shows a little umbrella, nobody is shamed.
 */

export interface StreakMilestone {
  days: number;
  coins: number;
  xp: number;
  label: string;
  emoji: string;
}

export const STREAK_MILESTONES: StreakMilestone[] = [
  { days: 3, coins: 60, xp: 40, label: "Three days in", emoji: "🎁" },
  { days: 7, coins: 150, xp: 90, label: "A whole week", emoji: "🧧" },
  { days: 14, coins: 300, xp: 180, label: "Two weeks strong", emoji: "🎀" },
  { days: 30, coins: 700, xp: 400, label: "A month of visits", emoji: "🏮" },
  { days: 60, coins: 1500, xp: 800, label: "Two months", emoji: "🎇" },
  { days: 100, coins: 3000, xp: 1500, label: "One hundred days", emoji: "👑" },
];

/** flame stage by streak length — the cozy alternative to a big scary number */
export function flameStage(streakDays: number): { emoji: string; name: string } {
  if (streakDays >= 100) return { emoji: "☄️", name: "Comet" };
  if (streakDays >= 30) return { emoji: "🌟", name: "Beacon" };
  if (streakDays >= 14) return { emoji: "🔥", name: "Bonfire" };
  if (streakDays >= 7) return { emoji: "🕯️", name: "Lantern" };
  if (streakDays >= 3) return { emoji: "✨", name: "Spark" };
  return { emoji: "🌱", name: "Sprout" };
}

/** milestones earned but not yet opened */
export function claimableMilestones(profile: UserProfile): StreakMilestone[] {
  const claimed = profile.streakMilestonesClaimed ?? [];
  return STREAK_MILESTONES.filter((m) => profile.streakDays >= m.days && !claimed.includes(m.days));
}

export function nextMilestone(streakDays: number): StreakMilestone | null {
  return STREAK_MILESTONES.find((m) => m.days > streakDays) ?? null;
}

/* ── grace ──────────────────────────────────────────────────── */

/** whole days between two YYYY-MM-DD keys (b − a) */
export function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);
}

export function dayKeyOffset(offsetDays: number, from = new Date()): string {
  return todayKey(new Date(from.getTime() + offsetDays * 86_400_000));
}

/** grace recharges 7 days after it was last spent */
export function graceAvailable(profile: UserProfile, today = todayKey()): boolean {
  const graced = profile.streakGraceDays ?? [];
  const last = graced[graced.length - 1];
  return !last || dayDiff(last, today) >= 7;
}

/* ── calendar ───────────────────────────────────────────────── */

export type CalendarCell = {
  day: string; // YYYY-MM-DD
  state: "active" | "graced" | "quiet" | "future";
  isToday: boolean;
};

/** last `weeks` full weeks (Mon-first) for the streak calendar */
export function streakCalendar(
  days: Record<string, DayStats>,
  graceDays: string[],
  weeks = 8,
  now = new Date()
): CalendarCell[][] {
  const today = todayKey(now);
  const monOffset = (now.getDay() + 6) % 7; // days since Monday
  const rows: CalendarCell[][] = [];
  for (let w = weeks - 1; w >= 0; w--) {
    const row: CalendarCell[] = [];
    for (let d = 0; d < 7; d++) {
      const offset = -(w * 7) - monOffset + d;
      const day = dayKeyOffset(offset, now);
      const stats = days[day];
      const active = !!stats && (stats.learned > 0 || stats.reviews > 0 || stats.xp > 0);
      const state: CalendarCell["state"] =
        day > today ? "future" : active ? "active" : graceDays.includes(day) ? "graced" : "quiet";
      row.push({ day, state, isToday: day === today });
    }
    rows.push(row);
  }
  return rows;
}
