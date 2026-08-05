"use client";

/** Personal memory hints are stored locally. Legacy image-only hints remain readable. */

const DB_NAME = "lexirush";
const STORE = "sketches";

export interface MemoryHint {
  image: Blob | null;
  text: string;
}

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

export async function saveHint(wordId: string, hint: MemoryHint): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ image: hint.image, text: hint.text.trim().slice(0, 180) }, wordId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getHint(wordId: string): Promise<MemoryHint | null> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(wordId);
      req.onsuccess = () => {
        const value = req.result as Blob | MemoryHint | undefined;
        if (!value) resolve(null);
        else if (value instanceof Blob) resolve({ image: value, text: "" });
        else resolve({ image: value.image instanceof Blob ? value.image : null, text: value.text ?? "" });
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

/** Compatibility helpers for older image-only call sites. */
export async function saveSketch(wordId: string, blob: Blob): Promise<void> {
  await saveHint(wordId, { image: blob, text: "" });
}

export async function getSketch(wordId: string): Promise<Blob | null> {
  return (await getHint(wordId))?.image ?? null;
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
