"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signInAnonymously } from "firebase/auth";
import { useLexi } from "./store";
import { firebaseConfigured, getFirebaseAuth } from "./firebase/client";
import { isUserSynced, subscribeToUserSync } from "./firebase/sync";

/**
 * Try-first auth: a brand-new visitor is signed in anonymously the
 * moment they need a session — no account wall. Progress lives on the
 * invisible guest account and can be upgraded (linked) to Google/email
 * later from the profile page without losing anything.
 *
 * Without Firebase configured the app runs fully local-first, as ever.
 */
export function useRequireAuth(): boolean {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      // no Firebase → local-first mode, nothing to wait for
      setReady(true);
      return;
    }

    let activeUserId: string | null = null;
    const markReady = (syncedUserId?: string) => {
      if (!activeUserId || (syncedUserId && syncedUserId !== activeUserId) || !isUserSynced(activeUserId)) return;
      setReady(true);
    };
    const unsubscribeSync = subscribeToUserSync(markReady);
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      activeUserId = user?.uid ?? null;
      if (!user) {
        setReady(false);
        // try-first: mint an invisible guest account on the spot; if that
        // fails (offline, provider disabled) fall back to the login page
        signInAnonymously(auth).catch(() => router.replace("/login"));
        return;
      }
      markReady();
    });

    return () => {
      unsubscribeAuth();
      unsubscribeSync();
    };
  }, [router]);

  return ready;
}

/** Redirect to onboarding until the profile is set up. Returns readiness. */
export function useRequireOnboarding(): boolean {
  const router = useRouter();
  const authenticated = useRequireAuth();
  const hydrated = useLexi((s) => s.hydrated);
  const onboarded = useLexi((s) => s.profile.onboarded);
  useEffect(() => {
    if (authenticated && hydrated && !onboarded) router.replace("/onboarding");
  }, [authenticated, hydrated, onboarded, router]);
  return authenticated && hydrated && onboarded;
}

export interface AccountState {
  /** Firebase configured at all */
  configured: boolean;
  /** signed in (anonymous or full) */
  signedIn: boolean;
  /** guest account that hasn't been linked yet */
  isAnonymous: boolean;
  email: string | null;
}

/** live view of the auth situation, for save-progress prompts */
export function useAccountState(): AccountState {
  const [state, setState] = useState<AccountState>({
    configured: firebaseConfigured(),
    signedIn: false,
    isAnonymous: false,
    email: null,
  });

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    return onAuthStateChanged(auth, (user) => {
      setState({
        configured: true,
        signedIn: !!user,
        isAnonymous: user?.isAnonymous ?? false,
        email: user?.email ?? null,
      });
    });
  }, []);

  return state;
}
