"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AccountLinkCard } from "@/components/AccountLinkCard";
import { GlassCard } from "@/components/ui/GlassCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { WordRow } from "@/components/WordRow";
import { useRequireOnboarding } from "@/lib/hooks";
import { learnedCount, shelvedCount, dueWords, totalReviews, useLexi } from "@/lib/store";
import { getEntry } from "@/data/vocab";
import { LANGUAGE_META, LANGUAGES } from "@/lib/types";
import { clsx } from "@/lib/clsx";

export default function ProfilePage() {
  const ready = useRequireOnboarding();
  const router = useRouter();
  const profile = useLexi((s) => s.profile);
  const progress = useLexi((s) => s.progress);
  const days = useLexi((s) => s.days);
  const scores = useLexi((s) => s.scores);
  const setLastActiveLang = useLexi((s) => s.setLastActiveLang);

  if (!ready) return null;

  const difficult = Object.values(progress).filter((p) => p.difficult);
  const recent = [...scores].slice(-5).reverse();
  const pieces = Object.keys(progress).length;

  return (
    <AppShell>
      <PageHeader
        title={profile.name || "Learner"}
        subtitle={`Collecting since ${new Date(profile.createdAt).toLocaleDateString()}`}
        backHref="/home"
        right={
          <Link
            href="/settings"
            aria-label="Settings"
            className="pressable flex h-11 w-11 items-center justify-center rounded-full border-[1.5px] border-glass-border bg-glass text-brand-a hover:bg-[var(--block-pink)]"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z" />
            </svg>
          </Link>
        }
      />

      {/* the ledger */}
      <GlassCard block="pink" className="p-6">
        <div className="grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-3xl font-bold text-brand-a">{pieces}</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-ink-dim">pieces collected</p>
          </div>
          <div>
            <p className="text-3xl font-bold text-brand-a">{profile.streakDays}</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-ink-dim">days running</p>
          </div>
          <div>
            <p className="text-3xl font-bold text-brand-a">{totalReviews(days)}</p>
            <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-ink-dim">polish sessions</p>
          </div>
        </div>
      </GlassCard>

      {/* guest → account upgrade (or synced state) */}
      <AccountLinkCard />

      {/* per-language shelves */}
      <section className="mt-5">
        <h2 className="display mb-3 text-sm text-brand-a">Shelves</h2>
        <div className="flex flex-col gap-3">
          {LANGUAGES.map((code, i) => {
            const m = LANGUAGE_META[code];
            const learned = learnedCount(progress, code);
            const shelf = shelvedCount(progress, code);
            const due = dueWords(progress, code).length;
            const blocks = ["blue", "yellow", "lilac"] as const;
            return (
              <button
                key={code}
                onClick={() => {
                  setLastActiveLang(code);
                  router.push("/collection");
                }}
                className="text-left"
              >
                <GlassCard block={blocks[i]} className={clsx(m.accentClass, "pressable flex items-center gap-4 p-4")}>
                  <span className={clsx("display flex h-11 w-11 items-center justify-center rounded-xl border-[1.5px] border-glass-border bg-glass text-sm font-bold", m.fontClass)}>
                    {m.nativeName.slice(0, 2)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-lg font-bold">{m.name}</p>
                    <p className="text-xs text-ink-dim">
                      {learned} collected · {shelf} shelved{" "}
                      {due > 0 && <span className="font-bold text-brand-a">· {due} want practice</span>}
                    </p>
                  </div>
                  <span className="text-brand-a" aria-hidden>
                    →
                  </span>
                </GlassCard>
              </button>
            );
          })}
        </div>
      </section>

      {/* recent games */}
      {recent.length > 0 && (
        <section className="mt-6">
          <h2 className="display mb-3 text-sm text-brand-a">Recent runs</h2>
          <div className="flex flex-col gap-2">
            {recent.map((s, i) => (
              <GlassCard key={i} className="flex items-center gap-3 px-4 py-3">
                <span className="text-lg">{s.game === "tower" ? "🗼" : "⚔️"}</span>
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-bold">{s.game === "tower" ? "Tower Stack" : "Word Army"}</span>
                  <span className="ml-2 text-ink-faint">{s.detail}</span>
                </span>
                <span className="display text-xs text-brand-a">{s.score}</span>
              </GlassCard>
            ))}
          </div>
        </section>
      )}

      {/* tricky words */}
      <section className="mt-6">
        <h2 className="display mb-3 text-sm text-brand-a">Tricky ones</h2>
        {difficult.length === 0 ? (
          <GlassCard className="p-6 text-center">
            <p className="text-2xl">💎</p>
            <p className="mt-2 text-sm text-ink-faint">
              Nothing flagged. Words you mark tricky during practice land here for extra attention.
            </p>
          </GlassCard>
        ) : (
          <div className="flex flex-col gap-3">
            {difficult.slice(0, 10).map((p) => {
              const entry = getEntry(p.wordId);
              return entry ? <WordRow key={p.wordId} entry={entry} progress={p} /> : null;
            })}
          </div>
        )}
      </section>
    </AppShell>
  );
}
