"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { useLexi } from "./store";
import { getFirebaseAuth } from "./firebase/client";
import { isUserSynced, subscribeToUserSync } from "./firebase/sync";

/** Require a fully loaded Firebase account before rendering private app UI. */
export function useRequireAuth(): boolean {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      router.replace("/login");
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
        router.replace("/login");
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
