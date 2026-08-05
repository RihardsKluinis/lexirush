import type { WordProgress, UserProfile, Language, LevelsState } from "./types";
import { LEVELS_PER_WORD, frontierIndex, levelSpec, mapSummary } from "./levels";
import { gameMeta } from "./arcade";
import { dayDiff } from "./streaks";
import { todayKey } from "./random";

/**
 * Stuck detection — the player-facing half of the tracker.
 *
 * Pure functions over local state that spot the classic stall patterns
 * and turn each one into a single gentle "get unstuck" action. Home
 * shows the top nudge; the same signals are what the owner dashboard
 * aggregates across players.
 */

export interface Nudge {
  id: string;
  icon: string;
  title: string;
  body: string;
  href: string;
  cta: string;
}

export function detectNudges(args: {
  lang: Language;
  profile: UserProfile;
  progress: Record<string, WordProgress>;
  levels: LevelsState;
  vocabTotal: number;
  now?: number;
}): Nudge[] {
  const { lang, profile, levels, vocabTotal } = args;
  const now = args.now ?? Date.now();
  const list = Object.values(args.progress).filter((p) => p.lang === lang);
  const collected = list.length;
  const langLevels = levels[lang];
  const nudges: Nudge[] = [];

  // 1 · the map wants more words — the core unlock loop
  const summary = mapSummary(langLevels, collected, vocabTotal);
  if (summary.nextState === "word-locked" && summary.wordsNeeded > 0) {
    const n = summary.wordsNeeded;
    nudges.push({
      id: "map-words",
      icon: "🔑",
      title: n === 1 ? "One word from new levels" : `${n} words from new levels`,
      body: `Collect ${n === 1 ? "one more word" : `${n} more words`} and ${
        n * LEVELS_PER_WORD
      } fresh levels open on the map.`,
      href: `/learn/${lang}`,
      cta: "Pick words",
    });
  }

  // 2 · bouncing off the same level
  const frontier = frontierIndex(langLevels);
  const attempt = langLevels?.[frontier];
  if (attempt && attempt.stars === 0 && attempt.attempts >= 3) {
    const spec = levelSpec(lang, frontier);
    const g = gameMeta(spec.game);
    nudges.push({
      id: `level-${frontier}`,
      icon: "🧗",
      title: `Level ${frontier + 1} is being stubborn`,
      body: `${g.title} wants ${spec.target} points. A quick practice round makes those words faster — then the wall falls.`,
      href: `/review/${lang}`,
      cta: "Warm up",
    });
  }

  // 3 · a pile of flagged-difficult words
  const difficult = list.filter((p) => p.difficult && !p.shelved);
  if (difficult.length >= 3) {
    nudges.push({
      id: "difficult",
      icon: "🩹",
      title: `${difficult.length} words keep slipping`,
      body: "A short rescue session gets them back on their feet — they'll show up first.",
      href: `/review/${lang}`,
      cta: "Rescue them",
    });
  }

  // 4 · review backlog creeping up
  const due = list.filter((p) => !p.shelved && p.stage !== "mastered" && p.dueAt <= now);
  if (due.length >= 15) {
    nudges.push({
      id: "backlog",
      icon: "☕",
      title: `${due.length} words want attention`,
      body: "No need to clear it all — a 5-card sip keeps the shelf tidy.",
      href: `/review/${lang}`,
      cta: "Quick tidy",
    });
  }

  // 5 · been away a few days
  if (profile.lastActiveDay && dayDiff(profile.lastActiveDay, todayKey(new Date(now))) >= 3) {
    nudges.push({
      id: "welcome-back",
      icon: "👋",
      title: "Welcome back",
      body: "One soft review restarts the rhythm — your shelf kept everything safe.",
      href: `/review/${lang}`,
      cta: "Ease in",
    });
  }

  return nudges;
}
