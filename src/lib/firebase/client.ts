"use client";

import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { browserLocalPersistence, getAuth, setPersistence, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

/** Firebase is optional; without configuration LexiRush stays local-first. */
let app: FirebaseApp | null | undefined;
let auth: Auth | null | undefined;
let firestore: Firestore | null | undefined;

export function firebaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID
  );
}

export function getFirebaseApp(): FirebaseApp | null {
  if (app !== undefined) return app;
  if (!firebaseConfigured()) {
    app = null;
    return app;
  }

  app =
    getApps().length > 0
      ? getApp()
      : initializeApp({
          apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY!,
          authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN!,
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID!,
          appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID!,
          messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
        });
  return app;
}

export function getFirebaseAuth(): Auth | null {
  if (auth !== undefined) return auth;
  const firebaseApp = getFirebaseApp();
  auth = firebaseApp ? getAuth(firebaseApp) : null;
  if (auth) {
    // Keep the signed-in account across reloads so cloud persistence is not
    // tied to a single tab or browser session.
    void setPersistence(auth, browserLocalPersistence);
  }
  return auth;
}

export function getFirebaseDb(): Firestore | null {
  if (firestore !== undefined) return firestore;
  const firebaseApp = getFirebaseApp();
  firestore = firebaseApp ? getFirestore(firebaseApp) : null;
  return firestore;
}
