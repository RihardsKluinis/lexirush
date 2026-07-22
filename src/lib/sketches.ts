"use client";

/**
 * Private memory-hint sketches.
 *
 * Always stored locally in IndexedDB (works offline, zero setup).
 * When Supabase is configured and the user is signed in, sketches are
 * additionally uploaded to the private `sketches` storage bucket under
 * `${userId}/${wordId}.png` — RLS policies restrict access to the owner.
 */

import { getSupabase } from "./supabase/client";

const DB_NAME = "lexirush";
const STORE = "sketches";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSketch(wordId: string, blob: Blob): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(blob, wordId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  // best-effort cloud copy
  void uploadSketchToCloud(wordId, blob);
}

export async function getSketch(wordId: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(wordId);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function deleteSketch(wordId: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(wordId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function uploadSketchToCloud(wordId: string, blob: Blob) {
  try {
    const supabase = getSupabase();
    if (!supabase) return;
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    await supabase.storage
      .from("sketches")
      .upload(`${data.user.id}/${wordId}.png`, blob, { upsert: true, contentType: "image/png" });
  } catch {
    // offline or unconfigured — local copy remains the source of truth
  }
}
