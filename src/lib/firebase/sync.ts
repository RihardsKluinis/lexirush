"use client";

import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { getFirebaseAuth, getFirebaseDb } from "./client";
import { useLexi, type DayStats, type LexiState } from "../store";
import { DEFAULT_PROFILE, type GameScore, type LevelsState, type UserProfile, type WordProgress } from "../types";

/**
 * Local state is always used immediately. Once signed in, a single owner-only
 * Firestore document syncs the learner's portable data between devices.
 * Sketch image blobs remain device-local because they live in IndexedDB.
 */
interface CloudSnapshot {
  schemaVersion?: number;
  profile?: UserProfile;
  progress?: Record<string, WordProgress>;
  scores?: GameScore[];
  days?: Record<string, DayStats>;
  questsClaimed?: Record<string, string[]>;
  coins?: number;
  stickers?: Record<string, number>;
  levels?: LevelsState;
  updatedAt?: number;
}

type LoadResult = "loaded" | "missing" | "error";
const LOCAL_OWNER_KEY = "lexirush:cloud-owner";

let started = false;
let activeUserId: string | null = null;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let authGeneration = 0;
let syncedUserId: string | null = null;
const syncListeners = new Set<(userId: string) => void>();

export function isUserSynced(userId: string): boolean {
  return syncedUserId === userId;
}

export function subscribeToUserSync(listener: (userId: string) => void): () => void {
  syncListeners.add(listener);
  return () => syncListeners.delete(listener);
}

export function startSync() {
  if (started) return;
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  if (!auth || !db) return;
  started = true;

  onAuthStateChanged(auth, (user) => {
    cancelScheduledPush();
    activeUserId = null;
    syncedUserId = null;
    authGeneration += 1;

    if (!user) {
      return;
    }

    void activateUser(user.uid, authGeneration);
  });

  useLexi.subscribe(() => {
    if (!activeUserId) return;
    cancelScheduledPush();
    pushTimer = setTimeout(() => void pushAll(), 750);
  });

  // Queue the latest state before a mobile browser backgrounds the app.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && activeUserId) {
      cancelScheduledPush();
      void pushAll();
    }
  });

  // If the first account read happened offline, try again once connectivity
  // returns. Uploads stay disabled until that read succeeds.
  window.addEventListener("online", () => {
    const userId = auth.currentUser?.uid;
    if (!userId || activeUserId === userId) return;
    authGeneration += 1;
    void activateUser(userId, authGeneration);
  });
}

export async function pushAll(): Promise<void> {
  const db = getFirebaseDb();
  const auth = getFirebaseAuth();
  const userId = activeUserId;
  if (!db || !userId || auth?.currentUser?.uid !== userId) return;

  const s = useLexi.getState();
  const snapshot: CloudSnapshot = {
    schemaVersion: 3,
    profile: s.profile,
    progress: s.progress,
    scores: s.scores,
    days: s.days,
    questsClaimed: s.questsClaimed,
    coins: s.coins,
    stickers: s.stickers,
    levels: s.levels,
    updatedAt: Date.now(),
  };

  try {
    await setDoc(doc(db, "users", userId), snapshot, { merge: true });
  } catch {
    // Offline or temporarily unavailable; the next local change retries.
  }
}

async function activateUser(userId: string, generation: number): Promise<void> {
  const previousOwner = localStorage.getItem(LOCAL_OWNER_KEY);
  const sameOwner = previousOwner === userId;
  const result = await loadUserState(userId, sameOwner);
  if (generation !== authGeneration || result === "error") return;

  if (previousOwner && !sameOwner) {
    // Never seed a new account with another account's browser state.
    if (result === "missing") useLexi.getState().resetAllData();
    else useLexi.setState({ sketched: {} });
  }

  localStorage.setItem(LOCAL_OWNER_KEY, userId);
  activeUserId = userId;
  syncedUserId = userId;
  for (const listener of syncListeners) listener(userId);
  // A missing document means this is a new account, so the existing anonymous
  // progress becomes its initial cloud state. Loaded legacy documents are also
  // rewritten once to add newly synced fields.
  await pushAll();
}

async function loadUserState(userId: string, useLocalFallback: boolean): Promise<LoadResult> {
  const db = getFirebaseDb();
  if (!db) return "error";

  try {
    const snapshot = await getDoc(doc(db, "users", userId));
    if (!snapshot.exists()) return "missing";
    const remote = snapshot.data() as CloudSnapshot;
    applyCloudSnapshot(remote, useLocalFallback);
    return "loaded";
  } catch {
    // Do not enable uploads when the initial read fails: that could overwrite
    // newer account data with a stale browser snapshot.
    return "error";
  }
}

function applyCloudSnapshot(remote: CloudSnapshot, useLocalFallback: boolean): void {
  const local = useLexi.getState();
  const fallback = useLocalFallback
    ? local
    : {
        profile: DEFAULT_PROFILE,
        progress: {},
        scores: [],
        days: {},
        questsClaimed: {},
        coins: 0,
        stickers: {},
        levels: {} as LevelsState,
      };
  const next: Partial<LexiState> = {
    profile: remote.profile ?? fallback.profile,
    progress: remote.progress ?? fallback.progress,
    scores: remote.scores ?? fallback.scores,
    days: remote.days ?? fallback.days,
    questsClaimed: remote.questsClaimed ?? fallback.questsClaimed,
    coins: typeof remote.coins === "number" ? remote.coins : fallback.coins,
    stickers: remote.stickers ?? fallback.stickers,
    levels: remote.levels ?? fallback.levels,
  };

  useLexi.setState(next);
}

function cancelScheduledPush(): void {
  if (!pushTimer) return;
  clearTimeout(pushTimer);
  pushTimer = null;
}
