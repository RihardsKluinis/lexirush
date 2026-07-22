"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useLexi } from "./store";

/** Redirect to onboarding until the profile is set up. Returns readiness. */
export function useRequireOnboarding(): boolean {
  const router = useRouter();
  const hydrated = useLexi((s) => s.hydrated);
  const onboarded = useLexi((s) => s.profile.onboarded);
  useEffect(() => {
    if (hydrated && !onboarded) router.replace("/onboarding");
  }, [hydrated, onboarded, router]);
  return hydrated && onboarded;
}
