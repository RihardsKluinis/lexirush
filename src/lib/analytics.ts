"use client";

import { collection, doc, writeBatch } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "./firebase/client";
import { todayKey } from "./random";

/**
 * Featherweight product analytics — enough to see where players get
 * stuck, nothing more. Events queue in localStorage and flush in small
 * batches to `users/{uid}/events` (owner-only Firestore rules, plus a
 * read grant for the app owner's dashboard — see the README).
 *
 * Everything is fire-and-forget: no UI path ever awaits analytics, and
 * without Firebase the queue just stays local and is trimmed.
 */

export type AnalyticsEventType =
  | "visit_landing"
  | "intro_start"
  | "intro_skip"
  | "intro_finish"
  | "onboard_step" // data: { step }
  | "onboard_done"
  | "first_level_won"
  | "learn_word"
  | "review_session" // data: { total, correct }
  | "level_run" // data: { index, game, score, stars }
  | "level_stuck" // data: { index, game, attempts }
  | "gacha_pull" // data: { collection, sticker, dup }
  | "collection_complete" // data: { collection }
  | "streak_milestone" // data: { days }
  | "nudge_shown" // data: { nudge }
  | "nudge_followed" // data: { nudge }
  | "account_linked";

export interface AnalyticsEvent {
  type: AnalyticsEventType;
  at: number;
  day: string;
  lang?: string;
  data?: Record<string, string | number | boolean>;
}

const QUEUE_KEY = "lexirush:evq";
const QUEUE_CAP = 300;
const FLUSH_EVERY_MS = 20_000;
const FLUSH_BATCH = 40;

let flushTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;

function readQueue(): AnalyticsEvent[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as AnalyticsEvent[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(q: AnalyticsEvent[]): void {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-QUEUE_CAP)));
  } catch {
    // storage full/blocked — analytics is never worth an error
  }
}

export function logEvent(
  type: AnalyticsEventType,
  extra?: { lang?: string; data?: Record<string, string | number | boolean> }
): void {
  if (typeof window === "undefined") return;
  const ev: AnalyticsEvent = { type, at: Date.now(), day: todayKey() };
  if (extra?.lang) ev.lang = extra.lang;
  if (extra?.data) ev.data = extra.data;
  writeQueue([...readQueue(), ev]);
  scheduleFlush();
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flush();
  }, FLUSH_EVERY_MS);
}

export async function flush(): Promise<void> {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const uid = auth?.currentUser?.uid;
  if (!db || !uid) return;

  const queue = readQueue();
  if (queue.length === 0) return;

  const chunk = queue.slice(0, FLUSH_BATCH);
  try {
    const batch = writeBatch(db);
    const col = collection(db, "users", uid, "events");
    for (const ev of chunk) batch.set(doc(col), ev);
    await batch.commit();
    writeQueue(readQueue().slice(chunk.length));
    if (readQueue().length > 0) scheduleFlush();
  } catch {
    // offline or rules not deployed yet — try again on the next schedule
    scheduleFlush();
  }
}

/** call once on app start (AppProviders) */
export function startAnalytics(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void flush();
  });
  scheduleFlush();
}
