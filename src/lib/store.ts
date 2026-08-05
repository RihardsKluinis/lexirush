"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEFAULT_PROFILE,
  DEFAULT_SCRIPT,
  GAME_UNLOCK,
  GameScore,
  Language,
  LevelProgress,
  LevelsState,
  ReviewResult,
  ScriptPref,
  UserProfile,
  VocabEntry,
  WordProgress,
} from "./types";
import { applyReviewToProgress, isDue, newWordProgress, sortDue } from "./srs";
import { todayKey } from "./random";
import { levelSpec, starReward, starsFor } from "./levels";
import { STREAK_MILESTONES, dayKeyOffset, graceAvailable } from "./streaks";
import { MAX_COPIES } from "./gacha";

export interface DayStats {
  learned: number;
  reviews: number;
  xp: number;
}

export interface LexiState {
  profile: UserProfile;
  /** wordId → progress */
  progress: Record<string, WordProgress>;
  /** wordIds with a locally saved sketch */
  sketched: Record<string, true>;
  scores: GameScore[];
  days: Record<string, DayStats>;
  /** dayKey → ids of daily arcade quests already claimed */
  questsClaimed: Record<string, string[]>;
  /** capsule coins — earned from runs & reviews, spent at the Pip Gacha */
  coins: number;
  /** gacha sticker collection: sticker id → copies owned */
  stickers: Record<string, number>;
  /** level-map progress per language */
  levels: LevelsState;
  hydrated: boolean;

  markHydrated: () => void;
  completeOnboarding: (name: string, lang: Language, dailyGoal: number) => void;
  setLastActiveLang: (lang: Language) => void;
  updateProfile: (patch: Partial<UserProfile>) => void;
  learnWord: (entry: VocabEntry) => void;
  /** "already know it" — straight to the shelf, no near-term reviews */
  knowWord: (entry: VocabEntry) => void;
  applyReview: (result: ReviewResult) => void;
  setDifficult: (wordId: string, difficult: boolean) => void;
  setShelved: (wordId: string, shelved: boolean) => void;
  setMastered: (wordId: string) => void;
  setScriptPref: (patch: Partial<ScriptPref>) => void;
  markSketched: (wordId: string) => void;
  unmarkSketched: (wordId: string) => void;
  recordScore: (score: GameScore) => void;
  /** claim a completed daily arcade quest (no-op if already claimed) */
  claimQuest: (day: string, questId: string, xp: number) => void;
  /** one gacha crank: spend coins, bank the sticker; duplicates pay XP */
  redeemPull: (cost: number, stickerId: string, dupXp: number) => void;
  /** a finished level-map run: bumps attempts, banks stars/score, pays star-delta rewards */
  recordLevelRun: (lang: Language, index: number, score: number) => void;
  /** open a streak milestone chest (no-op unless earned and unclaimed) */
  claimStreakMilestone: (days: number) => void;
  addXp: (amount: number) => void;
  resetAllData: () => void;
}

function touchDay(profile: UserProfile): UserProfile {
  const today = todayKey();
  if (profile.lastActiveDay === today) return profile;
  const yesterday = dayKeyOffset(-1);
  const dayBefore = dayKeyOffset(-2);

  if (profile.lastActiveDay === yesterday) {
    return { ...profile, lastActiveDay: today, streakDays: profile.streakDays + 1 };
  }

  // cozy grace: one quiet day per week is quietly forgiven — the streak
  // holds and the missed day is remembered as "graced" for the calendar
  if (profile.lastActiveDay === dayBefore && profile.streakDays > 0 && graceAvailable(profile, today)) {
    const graced = [...(profile.streakGraceDays ?? []), yesterday].slice(-20);
    return { ...profile, lastActiveDay: today, streakDays: profile.streakDays + 1, streakGraceDays: graced };
  }

  // a fresh streak starts — milestone chests become earnable again
  return { ...profile, lastActiveDay: today, streakDays: 1, streakMilestonesClaimed: [] };
}

function bumpDay(days: Record<string, DayStats>, patch: Partial<DayStats>): Record<string, DayStats> {
  const key = todayKey();
  const cur = days[key] ?? { learned: 0, reviews: 0, xp: 0 };
  return {
    ...days,
    [key]: {
      learned: cur.learned + (patch.learned ?? 0),
      reviews: cur.reviews + (patch.reviews ?? 0),
      xp: cur.xp + (patch.xp ?? 0),
    },
  };
}

export const XP = { learn: 12, know: 4, reviewCorrect: 6, reviewWrong: 1, gamePerPoint: 1 };

export const useLexi = create<LexiState>()(
  persist(
    (set) => ({
      profile: DEFAULT_PROFILE,
      progress: {},
      sketched: {},
      scores: [],
      days: {},
      questsClaimed: {},
      coins: 0,
      stickers: {},
      levels: {},
      hydrated: false,

      markHydrated: () => set({ hydrated: true }),

      completeOnboarding: (name, lang, dailyGoal) =>
        set((s) => ({
          profile: touchDay({
            ...s.profile,
            name,
            lastActiveLang: lang,
            dailyGoal,
            onboarded: true,
            createdAt: s.profile.createdAt || Date.now(),
          }),
        })),

      setLastActiveLang: (lang) => set((s) => ({ profile: { ...s.profile, lastActiveLang: lang } })),

      updateProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),

      learnWord: (entry) =>
        set((s) => {
          if (s.progress[entry.id]) return s;
          return {
            progress: { ...s.progress, [entry.id]: newWordProgress(entry.id, entry.lang) },
            profile: touchDay({ ...s.profile, xp: s.profile.xp + XP.learn, lastActiveLang: entry.lang }),
            days: bumpDay(s.days, { learned: 1, xp: XP.learn }),
          };
        }),

      knowWord: (entry) =>
        set((s) => {
          if (s.progress[entry.id]) return s;
          const now = Date.now();
          const known = {
            ...newWordProgress(entry.id, entry.lang, now),
            stage: "mastered" as const,
            ease: 2.5,
            intervalMin: 30 * 24 * 60,
            dueAt: now + 30 * 24 * 60 * 60_000,
            streak: 4,
            // "already know" parks it on the shelf: collected but out of games
            shelved: true,
          };
          return {
            progress: { ...s.progress, [entry.id]: known },
            profile: touchDay({ ...s.profile, xp: s.profile.xp + XP.know, lastActiveLang: entry.lang }),
            days: bumpDay(s.days, { xp: XP.know }),
          };
        }),

      applyReview: (result) =>
        set((s) => {
          const prev = s.progress[result.wordId];
          if (!prev) return s;
          const gained = result.correct ? XP.reviewCorrect : XP.reviewWrong;
          return {
            progress: { ...s.progress, [result.wordId]: applyReviewToProgress(prev, result) },
            profile: touchDay({ ...s.profile, xp: s.profile.xp + gained }),
            days: bumpDay(s.days, { reviews: 1, xp: gained }),
            // every correct rep drops a capsule coin
            coins: s.coins + (result.correct ? 1 : 0),
          };
        }),

      setDifficult: (wordId, difficult) =>
        set((s) => {
          const prev = s.progress[wordId];
          if (!prev) return s;
          return { progress: { ...s.progress, [wordId]: { ...prev, difficult } } };
        }),

      setShelved: (wordId, shelved) =>
        set((s) => {
          const prev = s.progress[wordId];
          if (!prev) return s;
          return { progress: { ...s.progress, [wordId]: { ...prev, shelved } } };
        }),

      setMastered: (wordId) =>
        set((s) => {
          const prev = s.progress[wordId];
          if (!prev) return s;
          const now = Date.now();
          return {
            progress: {
              ...s.progress,
              [wordId]: {
                ...prev,
                stage: "mastered",
                streak: Math.max(prev.streak, 4),
                intervalMin: Math.max(prev.intervalMin, 30 * 24 * 60),
                dueAt: now + 30 * 24 * 60 * 60_000,
                shelved: true,
              },
            },
          };
        }),

      setScriptPref: (patch) =>
        set((s) => ({
          profile: { ...s.profile, scriptPref: { ...(s.profile.scriptPref ?? DEFAULT_SCRIPT), ...patch } },
        })),

      markSketched: (wordId) => set((s) => ({ sketched: { ...s.sketched, [wordId]: true } })),
      unmarkSketched: (wordId) =>
        set((s) => {
          const next = { ...s.sketched };
          delete next[wordId];
          return { sketched: next };
        }),

      recordScore: (score) =>
        set((s) => ({
          scores: [...s.scores, score].slice(-200),
          profile: touchDay({ ...s.profile, xp: s.profile.xp + Math.round(score.score * XP.gamePerPoint) }),
          days: bumpDay(s.days, { xp: Math.round(score.score * XP.gamePerPoint) }),
          // every finished run pays capsule coins, scaled by the score
          coins: s.coins + 10 + Math.min(40, Math.round(score.score / 25)),
        })),

      claimQuest: (day, questId, xp) =>
        set((s) => {
          const cur = s.questsClaimed[day] ?? [];
          if (cur.includes(questId)) return s;
          // keep only the most recent handful of days
          const pruned: Record<string, string[]> = {};
          for (const k of Object.keys(s.questsClaimed).sort().slice(-9)) pruned[k] = s.questsClaimed[k];
          pruned[day] = [...cur, questId];
          return {
            questsClaimed: pruned,
            profile: touchDay({ ...s.profile, xp: s.profile.xp + xp }),
            days: bumpDay(s.days, { xp }),
          };
        }),

      redeemPull: (cost, stickerId, dupXp) =>
        set((s) => {
          if (s.coins < cost) return s;
          const had = s.stickers[stickerId] ?? 0;
          const isDup = had > 0;
          return {
            coins: s.coins - cost,
            // hard ceiling: the roll already rerolls capped stickers away,
            // but never store past MAX_COPIES even if one slips through
            stickers: { ...s.stickers, [stickerId]: Math.min(MAX_COPIES, had + 1) },
            ...(isDup
              ? {
                  profile: touchDay({ ...s.profile, xp: s.profile.xp + dupXp }),
                  days: bumpDay(s.days, { xp: dupXp }),
                }
              : {}),
          };
        }),

      recordLevelRun: (lang, index, score) =>
        set((s) => {
          const spec = levelSpec(lang, index);
          const prev: LevelProgress = s.levels[lang]?.[index] ?? { stars: 0, bestScore: 0, attempts: 0, completedAt: 0 };
          const stars = starsFor(spec, score);
          const improved = stars > prev.stars;
          const next: LevelProgress = {
            stars: improved ? stars : prev.stars,
            bestScore: Math.max(prev.bestScore, score),
            attempts: prev.attempts + 1,
            completedAt: prev.completedAt || (stars >= 1 ? Date.now() : 0),
          };
          const langLevels = { ...(s.levels[lang] ?? {}), [index]: next };
          if (!improved) return { levels: { ...s.levels, [lang]: langLevels } };

          const per = starReward(spec.tier);
          const starDelta = stars - prev.stars;
          const coins = per.coins * starDelta;
          const xp = per.xp * starDelta;
          return {
            levels: { ...s.levels, [lang]: langLevels },
            coins: s.coins + coins,
            profile: touchDay({ ...s.profile, xp: s.profile.xp + xp }),
            days: bumpDay(s.days, { xp }),
          };
        }),

      claimStreakMilestone: (days) =>
        set((s) => {
          const m = STREAK_MILESTONES.find((x) => x.days === days);
          const claimed = s.profile.streakMilestonesClaimed ?? [];
          if (!m || s.profile.streakDays < days || claimed.includes(days)) return s;
          return {
            coins: s.coins + m.coins,
            profile: touchDay({
              ...s.profile,
              xp: s.profile.xp + m.xp,
              streakMilestonesClaimed: [...claimed, days],
            }),
            days: bumpDay(s.days, { xp: m.xp }),
          };
        }),

      addXp: (amount) =>
        set((s) => ({
          profile: touchDay({ ...s.profile, xp: s.profile.xp + amount }),
          days: bumpDay(s.days, { xp: amount }),
        })),

      resetAllData: () =>
        set({ profile: DEFAULT_PROFILE, progress: {}, sketched: {}, scores: [], days: {}, questsClaimed: {}, coins: 0, stickers: {}, levels: {} }),
    }),
    {
      name: "lexirush:v1",
      skipHydration: true,
      partialize: (s) => ({
        profile: s.profile,
        progress: s.progress,
        sketched: s.sketched,
        scores: s.scores,
        days: s.days,
        questsClaimed: s.questsClaimed,
        coins: s.coins,
        stickers: s.stickers,
        levels: s.levels,
      }),
    }
  )
);

/* ── selectors (pure helpers over state) ────────────────────── */

export function progressForLang(progress: Record<string, WordProgress>, lang: Language): WordProgress[] {
  return Object.values(progress).filter((p) => p.lang === lang);
}

export function dueWords(progress: Record<string, WordProgress>, lang: Language, now = Date.now()): WordProgress[] {
  return sortDue(progressForLang(progress, lang).filter((p) => isActiveLearningWord(p) && isDue(p, now)), now);
}

/** Words that can appear in practice and learning games. */
export function isActiveLearningWord(progress: WordProgress): boolean {
  return !progress.shelved && progress.stage !== "mastered";
}

export function learnedCount(progress: Record<string, WordProgress>, lang: Language): number {
  return progressForLang(progress, lang).length;
}

export function masteredCount(progress: Record<string, WordProgress>, lang: Language): number {
  return progressForLang(progress, lang).filter((p) => p.stage === "mastered").length;
}

/** words the learner has parked on the shelf (excluded from mini-games) */
export function shelvedCount(progress: Record<string, WordProgress>, lang: Language): number {
  return progressForLang(progress, lang).filter((p) => p.shelved).length;
}

/** collected words that are still active in games (not shelved) */
export function playableCount(progress: Record<string, WordProgress>, lang: Language): number {
  return progressForLang(progress, lang).filter(isActiveLearningWord).length;
}

export function masteryPercent(progress: Record<string, WordProgress>, lang: Language): number {
  const list = progressForLang(progress, lang);
  if (list.length === 0) return 0;
  const score = list.reduce((acc, p) => {
    if (p.stage === "mastered") return acc + 1;
    if (p.stage === "reviewing") return acc + 0.55;
    return acc + 0.2;
  }, 0);
  return Math.round((score / list.length) * 100);
}

export function totalReviews(days: Record<string, DayStats>): number {
  return Object.values(days).reduce((a, d) => a + d.reviews, 0);
}

export function totalLearned(progress: Record<string, WordProgress>): number {
  return Object.keys(progress).length;
}

export function gamesUnlocked(progress: Record<string, WordProgress>, lang: Language): {
  unlocked: boolean;
  wordsLearned: number;
  needWords: number;
} {
  const wordsLearned = learnedCount(progress, lang);
  return {
    unlocked: wordsLearned >= GAME_UNLOCK.wordsLearned,
    wordsLearned,
    needWords: GAME_UNLOCK.wordsLearned,
  };
}

export function bestScore(scores: GameScore[], game: GameScore["game"], lang?: Language): GameScore | null {
  const pool = scores.filter((s) => s.game === game && (!lang || s.lang === lang));
  if (pool.length === 0) return null;
  return pool.reduce((best, s) => (s.score > best.score ? s : best));
}
