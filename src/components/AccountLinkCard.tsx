"use client";

import { useState } from "react";
import Link from "next/link";
import { EmailAuthProvider, GoogleAuthProvider, linkWithCredential, linkWithPopup } from "firebase/auth";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { getFirebaseAuth } from "@/lib/firebase/client";
import { useAccountState } from "@/lib/hooks";
import { logEvent } from "@/lib/analytics";
import { sfx } from "@/lib/audio";

/**
 * Guest → account upgrade. Linking keeps the same uid, so every word,
 * star, coin and sticker survives the jump — nothing to merge.
 */
export function AccountLinkCard() {
  const account = useAccountState();
  const [showEmail, setShowEmail] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!account.configured || !account.signedIn) return null;

  if (!account.isAnonymous) {
    return (
      <GlassCard className="mt-5 flex items-center gap-3 p-4">
        <span className="text-xl" aria-hidden>
          ☁️
        </span>
        <p className="text-xs text-ink-dim">
          Synced to <span className="font-bold">{account.email ?? "your account"}</span> — progress follows you to any
          device.
        </p>
      </GlassCard>
    );
  }

  const done = () => {
    logEvent("account_linked");
    sfx.fanfare();
    setMessage("Saved! Your shop now follows you everywhere. ✨");
    setBusy(false);
  };

  const fail = (error: unknown) => {
    setBusy(false);
    const raw = error instanceof Error ? error.message : "";
    if (raw.includes("credential-already-in-use") || raw.includes("email-already-in-use")) {
      setMessage("That account already exists — use Sign in instead (progress on this device stays put).");
    } else {
      setMessage(raw.replace(/^Firebase: /, "") || "Could not link the account. Try again.");
    }
  };

  const linkGoogle = () => {
    const auth = getFirebaseAuth();
    if (!auth?.currentUser) return;
    setBusy(true);
    setMessage(null);
    linkWithPopup(auth.currentUser, new GoogleAuthProvider()).then(done).catch(fail);
  };

  const linkEmail = () => {
    const auth = getFirebaseAuth();
    if (!auth?.currentUser || !email.includes("@") || password.length < 6) return;
    setBusy(true);
    setMessage(null);
    linkWithCredential(auth.currentUser, EmailAuthProvider.credential(email.trim(), password))
      .then(done)
      .catch(fail);
  };

  return (
    <GlassCard block="yellow" className="mt-5 p-5">
      <div className="flex items-start gap-3">
        <span className="text-2xl" aria-hidden>
          🛟
        </span>
        <div className="min-w-0 flex-1">
          <p className="display text-xs leading-relaxed">GUEST SHOP — SAVE YOUR PROGRESS</p>
          <p className="mt-1 text-xs text-ink-dim">
            Everything lives on this device for now. Attach a free account and your words, stars, coins and stickers
            follow you anywhere — nothing is lost, nothing to redo.
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-2.5">
        <GlowButton variant="glass" full disabled={busy} onClick={linkGoogle}>
          Save with Google
        </GlowButton>
        {!showEmail ? (
          <button
            onClick={() => setShowEmail(true)}
            className="pressable text-center text-xs font-semibold text-ink-dim hover:text-brand-a"
          >
            or save with email →
          </button>
        ) : (
          <div className="flex flex-col gap-2.5">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="glass w-full rounded-full px-5 py-3 text-sm outline-none focus:edge-glow"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (at least 6 characters)"
              autoComplete="new-password"
              className="glass w-full rounded-full px-5 py-3 text-sm outline-none focus:edge-glow"
            />
            <GlowButton full disabled={busy || !email.includes("@") || password.length < 6} onClick={linkEmail}>
              Save my shop
            </GlowButton>
          </div>
        )}
        <p className="text-center text-[11px] text-ink-faint">
          Already have an account?{" "}
          <Link href="/login" className="font-bold underline decoration-dotted hover:text-brand-a">
            Sign in
          </Link>
        </p>
      </div>
      {message && (
        <p role="status" aria-live="polite" className="mt-3 text-center text-xs text-ink-dim">
          {message}
        </p>
      )}
    </GlassCard>
  );
}
