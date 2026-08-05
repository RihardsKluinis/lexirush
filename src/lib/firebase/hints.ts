"use client";

import { collection, doc, getDocs, limit, query, setDoc, where } from "firebase/firestore";
import type { Language } from "../types";
import type { MemoryHint } from "../sketches";
import { hashSeed } from "../random";
import { getFirebaseAuth, getFirebaseDb } from "./client";

const MAX_SHARED_HINTS = 40;

export interface SharedMemoryHint {
  id: string;
  wordId: string;
  lang: Language;
  imageDataUrl: string;
  text: string;
  createdAt: number;
}

function requireFirebase() {
  const auth = getFirebaseAuth();
  const db = getFirebaseDb();
  const user = auth?.currentUser;
  if (!db || !user) throw new Error("Sign in to use community hints.");
  return { db, user };
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  if (!dataUrl) return null;
  const response = await fetch(dataUrl);
  return response.blob();
}

export async function publishSharedHint(wordId: string, lang: Language, hint: MemoryHint): Promise<void> {
  const { db, user } = requireFirebase();
  const imageDataUrl = hint.image ? await blobToDataUrl(hint.image) : "";
  if (!imageDataUrl && !hint.text.trim()) throw new Error("Add a drawing or text before sharing.");
  if (imageDataUrl.length > 380_000) throw new Error("This drawing is too large to share. Try a simpler sketch.");

  const sharedHintId = `${user.uid}_${hashSeed(wordId) >>> 0}`;
  await setDoc(doc(db, "sharedHints", sharedHintId), {
    wordId,
    lang,
    authorId: user.uid,
    imageDataUrl,
    text: hint.text.trim().slice(0, 180),
    createdAt: Date.now(),
  });
}

export async function listSharedHints(wordId: string): Promise<SharedMemoryHint[]> {
  const { db } = requireFirebase();
  const snapshot = await getDocs(query(collection(db, "sharedHints"), where("wordId", "==", wordId), limit(MAX_SHARED_HINTS)));
  return snapshot.docs
    .map((item) => {
      const data = item.data();
      return {
        id: item.id,
        wordId: String(data.wordId ?? ""),
        lang: data.lang as Language,
        imageDataUrl:
          typeof data.imageDataUrl === "string" && /^data:image\/(webp|png|jpeg);base64,/.test(data.imageDataUrl)
            ? data.imageDataUrl
            : "",
        text: typeof data.text === "string" ? data.text : "",
        createdAt: typeof data.createdAt === "number" ? data.createdAt : 0,
      };
    })
    .filter((hint) => hint.wordId === wordId && (hint.imageDataUrl || hint.text))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function reportSharedHint(hintId: string): Promise<void> {
  const { db, user } = requireFirebase();
  await setDoc(doc(db, "hintReports", `${user.uid}_${hintId}`), {
    hintId,
    reporterId: user.uid,
    createdAt: Date.now(),
  });
}
