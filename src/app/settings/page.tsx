"use client";

import { useEffect, useState } from "react";
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { useRequireOnboarding } from "@/lib/hooks";
import { useLexi } from "@/lib/store";
import { firebaseConfigured, getFirebaseAuth } from "@/lib/firebase/client";
import { ScriptToggle } from "@/components/ScriptToggle";
import { prefetchOfflineAudio, sfx } from "@/lib/audio";
import { getEntry } from "@/data/vocab";
import { clsx } from "@/lib/clsx";

export default function SettingsPage() {
  const ready = useRequireOnboarding();
  const profile = useLexi((s) => s.profile);
  const progress = useLexi((s) => s.progress);
  const updateProfile = useLexi((s) => s.updateProfile);
  const resetAllData = useLexi((s) => s.resetAllData);

  const [name, setName] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [offline, setOffline] = useState<{ done: number; total: number; busy: boolean } | null>(null);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    return onAuthStateChanged(auth, (user) => setAccountEmail(user?.email ?? null));
  }, []);

  if (!ready) return null;

  const cjkCollected = Object.values(progress)
    .filter((p) => p.lang === "ja" || p.lang === "zh")
    .map((p) => getEntry(p.wordId))
    .filter((e): e is NonNullable<typeof e> => Boolean(e))
    .map((e) => ({ text: e.headword, lang: e.lang }));

  const downloadOffline = async () => {
    setOffline({ done: 0, total: cjkCollected.length, busy: true });
    const n = await prefetchOfflineAudio(cjkCollected);
    setOffline({ done: n, total: cjkCollected.length, busy: false });
  };

  /* Legacy Supabase magic-link flow; retained only as migration reference.
  const sendMagicLink = async () => {
    const supabase = getSupabase();
    if (!supabase || !email.includes("@")) return;
    const { error } = await supabase.auth.signInWithOtp({ email });
    setAuthMsg(error ? `Could not send link: ${error.message}` : "Check your inbox for a sign-in link ✉️");
  };
  */

  const authenticate = async (mode: "sign-in" | "sign-up") => {
    const auth = getFirebaseAuth();
    if (!auth || !email.includes("@") || password.length < 6) return;
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      if (mode === "sign-up") {
        await createUserWithEmailAndPassword(auth, email, password);
        setAuthMsg("Account created — your progress is now backed up.");
      } else {
        await signInWithEmailAndPassword(auth, email, password);
        setAuthMsg("Signed in — syncing your progress.");
      }
      setPassword("");
    } catch (error) {
      const message = error instanceof Error ? error.message.replace(/^Firebase: /, "") : "Could not sign in.";
      setAuthMsg(message);
    } finally {
      setAuthBusy(false);
    }
  };

  const signOutAccount = async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    await signOut(auth);
    setAuthMsg("Signed out. This device keeps its local progress.");
  };

  const authenticateWithGoogle = async () => {
    const auth = getFirebaseAuth();
    if (!auth) return;
    setAuthBusy(true);
    setAuthMsg(null);
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
      setAuthMsg("Signed in with Google — syncing your progress.");
    } catch (error) {
      const message = error instanceof Error ? error.message.replace(/^Firebase: /, "") : "Could not sign in with Google.";
      setAuthMsg(message);
    } finally {
      setAuthBusy(false);
    }
  };

  return (
    <AppShell>
      <PageHeader title="Settings" backHref="/home" />

      {/* profile */}
      <Section title="Profile">
        <label className="block text-xs font-semibold text-ink-faint" htmlFor="name">
          Display name
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            id="name"
            value={name ?? profile.name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            className="glass min-w-0 flex-1 rounded-full px-5 py-3 text-sm font-semibold outline-none focus:edge-glow"
          />
          <GlowButton
            size="sm"
            disabled={name === null || name.trim() === profile.name}
            onClick={() => name !== null && updateProfile({ name: name.trim() || "Learner" })}
          >
            Save
          </GlowButton>
        </div>

        <p className="mt-4 text-xs font-semibold text-ink-faint">Daily goal (new words)</p>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {[3, 5, 10].map((g) => (
            <button
              key={g}
              onClick={() => updateProfile({ dailyGoal: g })}
              aria-pressed={profile.dailyGoal === g}
              className={clsx(
                "pressable rounded-2xl py-3 text-center display text-xs",
                profile.dailyGoal === g ? "card-accent" : "glass text-ink-dim"
              )}
            >
              {g}
            </button>
          ))}
        </div>
      </Section>

      {/* script display */}
      <Section title="Script">
        <p className="text-xs text-ink-faint">How Japanese and Chinese words are shown across the app.</p>
        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold">Japanese 日本語</span>
            <ScriptToggle lang="ja" />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-semibold">Chinese 中文</span>
            <ScriptToggle lang="zh" />
          </div>
        </div>
        <p className="mt-3 text-xs text-ink-faint">
          You can also flip this from any word card or your shelf. Answers always accept every form.
        </p>
      </Section>

      {/* sound */}
      <Section title="Sound">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold">Sound effects</p>
            <p className="text-xs text-ink-faint">Correct/incorrect chimes and game feedback</p>
          </div>
          <Toggle
            on={profile.soundEnabled}
            onChange={(v) => {
              updateProfile({ soundEnabled: v });
              if (v) setTimeout(() => sfx.pop(), 50);
            }}
          />
        </div>
        <div className="mt-4">
          <div className="flex justify-between text-xs font-semibold text-ink-faint">
            <span>Effects volume</span>
            <span>{Math.round(profile.effectsVolume * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(profile.effectsVolume * 100)}
            onChange={(e) => updateProfile({ effectsVolume: Number(e.target.value) / 100 })}
            onPointerUp={() => sfx.correct()}
            className="mt-2 w-full accent-[var(--brand-a)]"
            aria-label="Effects volume"
          />
        </div>
        <p className="mt-3 text-xs text-ink-faint">
          Word pronunciation uses native voices — an on-device voice when you have one, otherwise a bundled/streamed
          native clip. Japanese &amp; Chinese always speak, even without an OS voice pack.
        </p>

        {cjkCollected.length > 0 && (
          <div className="mt-4 border-t-[3px] border-[var(--outline)] pt-4">
            <p className="text-sm font-semibold">Offline audio</p>
            <p className="mt-0.5 text-xs text-ink-faint">
              Save native pronunciation for your {cjkCollected.length} Japanese &amp; Chinese words so it plays with no
              connection.
            </p>
            <GlowButton variant="glass" full size="sm" className="mt-3" disabled={offline?.busy} onClick={downloadOffline}>
              {offline?.busy ? "Saving…" : "Download audio for offline"}
            </GlowButton>
            {offline && !offline.busy && (
              <p className="mt-2 text-center text-xs text-ink-dim">
                {offline.done} of {offline.total} saved offline
                {offline.done < offline.total && " — the rest stream on demand"}
              </p>
            )}
          </div>
        )}
      </Section>

      {/* account / sync */}
      {/*
      <Section title="Account & sync">
        {supabaseConfigured() ? (
          <>
            <p className="text-xs text-ink-faint">
              Sign in to back up progress and sketches to the cloud and sync across devices.
            </p>
            <div className="mt-2 flex gap-2">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="glass min-w-0 flex-1 rounded-full px-5 py-3 text-sm outline-none focus:edge-glow"
              />
              <GlowButton size="sm" onClick={sendMagicLink} disabled={!email.includes("@")}>
                Send link
              </GlowButton>
            </div>
            {authMsg && <p className="mt-2 text-xs text-ink-dim">{authMsg}</p>}
          </>
        ) : (
          <p className="text-xs leading-relaxed text-ink-faint">
            Cloud sync is not configured in this deployment. Your progress and sketches are stored privately on this
            device. To enable sync, set <code className="rounded tint px-1">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code className="rounded tint px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> — see the README.
          </p>
        )}
      </Section>
      */}
      <FirebaseAccountPanel
        configured={firebaseConfigured()}
        accountEmail={accountEmail}
        email={email}
        password={password}
        busy={authBusy}
        message={authMsg}
        onEmailChange={setEmail}
        onPasswordChange={setPassword}
        onAuthenticate={authenticate}
        onGoogleAuthenticate={authenticateWithGoogle}
        onSignOut={signOutAccount}
      />

      {/* data */}
      <Section title="Data">
        {!confirmReset ? (
          <GlowButton variant="danger" full onClick={() => setConfirmReset(true)}>
            Reset all progress…
          </GlowButton>
        ) : (
          <div>
            <p className="mb-3 text-center text-sm font-semibold text-bad">
              This wipes every word, review, score and sketch on this device. No undo.
            </p>
            <div className="flex gap-2">
              <GlowButton variant="glass" full onClick={() => setConfirmReset(false)}>
                Keep my data
              </GlowButton>
              <GlowButton
                variant="danger"
                full
                onClick={() => {
                  resetAllData();
                  setConfirmReset(false);
                }}
              >
                Yes, reset
              </GlowButton>
            </div>
          </div>
        )}
      </Section>

      {/* credits */}
      <Section title="Credits & data">
        <p className="text-xs leading-relaxed text-ink-faint">
          Vocabulary curation informed by open dictionaries and frequency corpora. Full source and license details on
          the attribution page.
        </p>
        <Link href="/attribution" className="mt-3 block">
          <GlowButton variant="glass" full>
            Data sources & attribution
          </GlowButton>
        </Link>
        <p className="mt-4 text-center text-[11px] text-ink-faint">LexiRush · made with 🖤 for language nerds</p>
      </Section>
    </AppShell>
  );
}

function FirebaseAccountPanel({
  configured,
  accountEmail,
  email,
  password,
  busy,
  message,
  onEmailChange,
  onPasswordChange,
  onAuthenticate,
  onGoogleAuthenticate,
  onSignOut,
}: {
  configured: boolean;
  accountEmail: string | null;
  email: string;
  password: string;
  busy: boolean;
  message: string | null;
  onEmailChange: (email: string) => void;
  onPasswordChange: (password: string) => void;
  onAuthenticate: (mode: "sign-in" | "sign-up") => Promise<void>;
  onGoogleAuthenticate: () => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const valid = email.includes("@") && password.length >= 6;

  return (
    <Section title="Account & sync">
      {!configured ? (
        <p className="text-xs leading-relaxed text-ink-faint">
          Cloud sync is not configured in this deployment. Your progress and sketches are stored privately on this
          device. Add the Firebase values from <code className="rounded tint px-1">.env.example</code> to enable
          progress sync.
        </p>
      ) : accountEmail ? (
        <div>
          <p className="text-xs text-ink-faint">
            Signed in as {accountEmail}. Your profile, learning progress, scores, coins, stickers, and quests sync across
            your devices.
          </p>
          <GlowButton variant="glass" full size="sm" className="mt-3" onClick={() => void onSignOut()}>
            Sign out
          </GlowButton>
        </div>
      ) : (
        <div>
          <p className="text-xs text-ink-faint">Create an account to back up learning progress and sync it across devices.</p>
          <GlowButton
            variant="glass"
            full
            size="sm"
            className="mt-3"
            onClick={() => void onGoogleAuthenticate()}
            disabled={busy}
          >
            Continue with Google
          </GlowButton>
          <div className="my-3 flex items-center gap-2 text-[11px] font-semibold text-ink-faint">
            <span className="h-px flex-1 bg-[var(--outline)]" />
            or use email
            <span className="h-px flex-1 bg-[var(--outline)]" />
          </div>
          <div className="mt-3 space-y-2">
            <input
              type="email"
              value={email}
              onChange={(event) => onEmailChange(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              className="glass w-full rounded-full px-5 py-3 text-sm outline-none focus:edge-glow"
            />
            <input
              type="password"
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              placeholder="Password (at least 6 characters)"
              autoComplete="current-password"
              className="glass w-full rounded-full px-5 py-3 text-sm outline-none focus:edge-glow"
            />
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <GlowButton variant="glass" size="sm" onClick={() => void onAuthenticate("sign-in")} disabled={busy || !valid}>
              Sign in
            </GlowButton>
            <GlowButton size="sm" onClick={() => void onAuthenticate("sign-up")} disabled={busy || !valid}>
              Create account
            </GlowButton>
          </div>
        </div>
      )}
      {message && <p className="mt-2 text-xs text-ink-dim">{message}</p>}
    </Section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <GlassCard className="mb-4 p-5">
      <h2 className="display mb-3 text-xs leading-relaxed">{title}</h2>
      {children}
    </GlassCard>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={clsx(
        "relative h-8 w-14 rounded-full transition-colors duration-300",
        on ? "card-accent" : "tint-strong"
      )}
    >
      <span
        className={clsx(
          "absolute top-1 h-6 w-6 rounded-full bg-glass-strong border border-glass-border shadow transition-all duration-300",
          on ? "left-7" : "left-1"
        )}
      />
    </button>
  );
}
