"use client";

import { useEffect } from "react";
import { MotionConfig } from "framer-motion";
import { useLexi } from "@/lib/store";
import { configureSfx, primeAudio } from "@/lib/audio";
import { startSync } from "@/lib/firebase/sync";
import { startAnalytics } from "@/lib/analytics";

export function AppProviders({ children }: { children: React.ReactNode }) {
  const soundEnabled = useLexi((s) => s.profile.soundEnabled);
  const effectsVolume = useLexi((s) => s.profile.effectsVolume);

  useEffect(() => {
    // markHydrated only after rehydration resolves — a set() before that
    // would persist default state over the stored snapshot
    void Promise.resolve(useLexi.persist.rehydrate()).then(() => {
      useLexi.getState().markHydrated();
      startSync();
      startAnalytics();
    });
  }, []);

  useEffect(() => {
    configureSfx(soundEnabled, effectsVolume);
  }, [soundEnabled, effectsVolume]);

  useEffect(() => {
    primeAudio();
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
