"use client";

import { getSupabase } from "./client";
import { useLexi, DayStats } from "../store";
import { UserProfile, WordProgress } from "../types";

/**
 * Best-effort cloud sync. Local storage is always the source of truth for
 * responsiveness; when Supabase is configured and a session exists we
 *  - pull once after sign-in (server wins only for words the device has
 *    never seen; otherwise the freshest `lastReviewedAt` wins), then
 *  - debounce-push snapshots on every store change.
 */

let started = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;

export function startSync() {
  if (started) return;
  const supabase = getSupabase();
  if (!supabase) return;
  started = true;

  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "INITIAL_SESSION") void pullMerge();
  });

  useLexi.subscribe(() => {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => void pushAll(), 4000);
  });
}

async function currentUserId(): Promise<string | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

export async function pushAll(): Promise<void> {
  const supabase = getSupabase();
  const userId = await currentUserId();
  if (!supabase || !userId) return;
  const s = useLexi.getState();

  const profileRow = {
    id: userId,
    name: s.profile.name,
    daily_goal: s.profile.dailyGoal,
    last_active_lang: s.profile.lastActiveLang,
    xp: s.profile.xp,
    streak_days: s.profile.streakDays,
    last_active_day: s.profile.lastActiveDay || null,
    sound_enabled: s.profile.soundEnabled,
    effects_volume: s.profile.effectsVolume,
    updated_at: new Date().toISOString(),
  };

  const progressRows = Object.values(s.progress).map((p) => ({
    user_id: userId,
    word_id: p.wordId,
    lang: p.lang,
    stage: p.stage,
    ease: p.ease,
    interval_min: p.intervalMin,
    due_at: new Date(p.dueAt).toISOString(),
    reps: p.reps,
    lapses: p.lapses,
    streak: p.streak,
    difficult: p.difficult,
    learned_at: new Date(p.learnedAt).toISOString(),
    last_reviewed_at: new Date(p.lastReviewedAt).toISOString(),
    avg_response_ms: p.avgResponseMs,
    updated_at: new Date().toISOString(),
  }));

  const dayRows = Object.entries(s.days).map(([day, d]) => ({
    user_id: userId,
    day,
    learned: d.learned,
    reviews: d.reviews,
    xp: d.xp,
  }));

  try {
    await supabase.from("profiles").upsert(profileRow);
    if (progressRows.length > 0) await supabase.from("word_progress").upsert(progressRows);
    if (dayRows.length > 0) await supabase.from("daily_stats").upsert(dayRows);
  } catch {
    // offline — the next store change retries
  }
}

export async function pullMerge(): Promise<void> {
  const supabase = getSupabase();
  const userId = await currentUserId();
  if (!supabase || !userId) return;

  try {
    const [{ data: profile }, { data: progress }, { data: daysData }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
      supabase.from("word_progress").select("*").eq("user_id", userId),
      supabase.from("daily_stats").select("*").eq("user_id", userId),
    ]);

    const s = useLexi.getState();

    if (profile) {
      const merged: Partial<UserProfile> = {};
      if (profile.xp > s.profile.xp) {
        merged.xp = profile.xp;
        merged.streakDays = profile.streak_days;
        merged.lastActiveDay = profile.last_active_day ?? s.profile.lastActiveDay;
      }
      if (Object.keys(merged).length > 0) s.updateProfile(merged);
    }

    if (progress && progress.length > 0) {
      const local = { ...s.progress };
      let changed = false;
      for (const row of progress) {
        const remote: WordProgress = {
          wordId: row.word_id,
          lang: row.lang,
          stage: row.stage,
          ease: row.ease,
          intervalMin: row.interval_min,
          dueAt: new Date(row.due_at).getTime(),
          reps: row.reps,
          lapses: row.lapses,
          streak: row.streak,
          difficult: row.difficult,
          learnedAt: new Date(row.learned_at).getTime(),
          lastReviewedAt: new Date(row.last_reviewed_at).getTime(),
          avgResponseMs: row.avg_response_ms,
        };
        const mine = local[remote.wordId];
        if (!mine || remote.lastReviewedAt > mine.lastReviewedAt) {
          local[remote.wordId] = remote;
          changed = true;
        }
      }
      if (changed) useLexi.setState({ progress: local });
    }

    if (daysData && daysData.length > 0) {
      const local: Record<string, DayStats> = { ...s.days };
      let changed = false;
      for (const row of daysData) {
        const key = typeof row.day === "string" ? row.day : String(row.day);
        const mine = local[key];
        if (!mine || row.reviews > mine.reviews || row.learned > mine.learned) {
          local[key] = { learned: row.learned, reviews: row.reviews, xp: row.xp };
          changed = true;
        }
      }
      if (changed) useLexi.setState({ days: local });
    }
  } catch {
    // best effort
  }
}
