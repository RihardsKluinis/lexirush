"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
} from "firebase/auth";
import { Aurora } from "@/components/ui/Aurora";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot } from "@/components/Mascot";
import { firebaseConfigured, getFirebaseAuth } from "@/lib/firebase/client";
import { isUserSynced, subscribeToUserSync } from "@/lib/firebase/sync";
import { useLexi } from "@/lib/store";

export default function LoginPage() {
  const router = useRouter();
  const hydrated = useLexi((state) => state.hydrated);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;

    let currentUserId: string | null = null;
    const openProfileWhenReady = (syncedUserId?: string) => {
      if (!currentUserId || (syncedUserId && syncedUserId !== currentUserId) || !isUserSynced(currentUserId)) return;
      const target = useLexi.getState().profile.onboarded ? "/home" : "/onboarding";
      router.replace(target);
    };

    const unsubscribeSync = subscribeToUserSync(openProfileWhenReady);
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      currentUserId = user?.uid ?? null;
      if (!user) return;
      setBusy(true);
      setMessage("Loading your saved profile…");
      openProfileWhenReady();
    });

    return () => {
      unsubscribeAuth();
      unsubscribeSync();
    };
  }, [router]);

  const authenticate = async (mode: "sign-in" | "sign-up") => {
    const auth = getFirebaseAuth();
    if (!auth || !email.includes("@") || password.length < 6) return;

    setBusy(true);
    setMessage(null);
    try {
      if (mode === "sign-up") await createUserWithEmailAndPassword(auth, email.trim(), password);
      else await signInWithEmailAndPassword(auth, email.trim(), password);
      setPassword("");
    } catch (error) {
      setBusy(false);
      setMessage(readableAuthError(error));
    }
  };

  const authenticateWithGoogle = async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;

    setBusy(true);
    setMessage(null);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error) {
      setBusy(false);
      setMessage(readableAuthError(error));
    }
  };

  const configured = firebaseConfigured();
  const valid = email.includes("@") && password.length >= 6;

  return (
    <main className="relative flex min-h-dvh items-center justify-center px-5 py-10">
      <Aurora />
      <GlassCard className="relative z-10 w-full max-w-md p-6 sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="display text-[9px] uppercase tracking-[0.16em] text-ink-faint">Your account</p>
            <h1 className="display mt-3 text-lg leading-relaxed text-brand-a">Sign in to LexiRush</h1>
          </div>
          <Mascot size={64} />
        </div>

        <p className="mt-3 text-sm leading-relaxed text-ink-dim">
          Your profile and learning progress are saved to your account and restored on every device.
        </p>

        {!configured ? (
          <p className="mt-5 rounded-2xl tint p-4 text-sm text-bad">
            Account login is not configured for this deployment. Add the Firebase environment values and redeploy.
          </p>
        ) : (
          <>
            <GlowButton
              variant="glass"
              full
              className="mt-6"
              disabled={busy || !hydrated}
              onClick={() => void authenticateWithGoogle()}
            >
              Continue with Google
            </GlowButton>

            <div className="my-4 flex items-center gap-3 text-[11px] font-semibold text-ink-faint">
              <span className="h-px flex-1 bg-[var(--outline)]" />
              or use email
              <span className="h-px flex-1 bg-[var(--outline)]" />
            </div>

            <div className="space-y-3">
              <label className="block">
                <span className="sr-only">Email</span>
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  className="glass w-full rounded-full px-5 py-3.5 text-sm outline-none focus:edge-glow"
                />
              </label>
              <label className="block">
                <span className="sr-only">Password</span>
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && valid && !busy) void authenticate("sign-in");
                  }}
                  placeholder="Password (at least 6 characters)"
                  autoComplete="current-password"
                  className="glass w-full rounded-full px-5 py-3.5 text-sm outline-none focus:edge-glow"
                />
              </label>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <GlowButton
                variant="glass"
                onClick={() => void authenticate("sign-in")}
                disabled={busy || !hydrated || !valid}
              >
                Sign in
              </GlowButton>
              <GlowButton onClick={() => void authenticate("sign-up")} disabled={busy || !hydrated || !valid}>
                Create account
              </GlowButton>
            </div>

            <button
              disabled={busy || !hydrated}
              onClick={() => {
                const auth = getFirebaseAuth();
                if (!auth) return;
                setBusy(true);
                setMessage(null);
                signInAnonymously(auth).catch((error) => {
                  setBusy(false);
                  setMessage(readableAuthError(error));
                });
              }}
              className="pressable mt-4 block w-full text-center text-sm font-semibold text-ink-faint hover:text-brand-a disabled:opacity-40"
            >
              Just browsing? Continue as guest →
            </button>
          </>
        )}

        {message && (
          <p role="status" aria-live="polite" className="mt-4 text-center text-sm text-ink-dim">
            {message}
          </p>
        )}

        <Link href="/" className="mt-6 block text-center text-sm font-semibold text-ink-faint hover:text-brand-a">
          ← Back to the introduction
        </Link>
      </GlassCard>
    </main>
  );
}

function readableAuthError(error: unknown): string {
  if (!(error instanceof Error)) return "Could not sign in. Please try again.";
  if (error.message.includes("admin-restricted-operation")) {
    return "Guest mode isn't switched on yet — enable the Anonymous provider in Firebase Authentication → Sign-in method.";
  }
  return error.message
    .replace(/^Firebase: /, "")
    .replace(/\s*\(auth\/invalid-credential\)\.?$/, "")
    .replace(/\s*\(auth\/email-already-in-use\)\.?$/, "");
}
