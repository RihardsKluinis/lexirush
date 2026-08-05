"use client";

import { useEffect, useMemo, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { collection, collectionGroup, getDocs, limit, query } from "firebase/firestore";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { getFirebaseAuth, getFirebaseDb } from "@/lib/firebase/client";
import { AnalyticsEvent } from "@/lib/analytics";
import { getEntry } from "@/data/vocab";
import { dayKeyOffset } from "@/lib/streaks";
import { todayKey } from "@/lib/random";
import type { LevelsState, UserProfile, WordProgress } from "@/lib/types";
import { clsx } from "@/lib/clsx";

/**
 * /admin — the owner's stuck-tracker dashboard.
 *
 * Reads every learner snapshot (plus recent events) and answers one
 * question: where do players stall? Gated by NEXT_PUBLIC_OWNER_UIDS
 * client-side and by Firestore rules server-side (see README — without
 * the owner read grant these queries simply fail).
 */

interface UserDoc {
  profile?: UserProfile;
  progress?: Record<string, WordProgress>;
  levels?: LevelsState;
  days?: Record<string, { learned: number; reviews: number; xp: number }>;
  coins?: number;
}

type Status = "checking" | "not-owner" | "loading" | "error" | "ready";

function ownerUids(): string[] {
  return (process.env.NEXT_PUBLIC_OWNER_UIDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function AdminDashboard() {
  const [status, setStatus] = useState<Status>("checking");
  const [uid, setUid] = useState<string | null>(null);
  const [users, setUsers] = useState<UserDoc[]>([]);
  const [events, setEvents] = useState<AnalyticsEvent[]>([]);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setStatus("not-owner");
      return;
    }
    return onAuthStateChanged(auth, (user) => {
      setUid(user?.uid ?? null);
      if (!user || !ownerUids().includes(user.uid)) {
        setStatus("not-owner");
        return;
      }
      setStatus("loading");
    });
  }, []);

  useEffect(() => {
    if (status !== "loading") return;
    const db = getFirebaseDb();
    if (!db) {
      setStatus("error");
      return;
    }
    Promise.all([
      getDocs(collection(db, "users")),
      getDocs(query(collectionGroup(db, "events"), limit(2000))).catch(() => null),
    ])
      .then(([userSnap, eventSnap]) => {
        setUsers(userSnap.docs.map((d) => d.data() as UserDoc));
        setEvents(eventSnap ? eventSnap.docs.map((d) => d.data() as AnalyticsEvent) : []);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  }, [status]);

  const stats = useMemo(() => computeStats(users, events), [users, events]);

  return (
    <AppShell tabs={false}>
      <PageHeader title="Shopkeeper's office" subtitle="Where players sail, where they run aground" backHref="/home" />

      {status === "checking" && <GlassCard className="p-6 text-center text-sm text-ink-dim">Checking the keys…</GlassCard>}

      {status === "not-owner" && (
        <GlassCard block="pink" className="p-6 text-center">
          <p className="display text-sm leading-relaxed">OWNER ONLY</p>
          <p className="mt-2 text-sm text-ink-dim">
            This room is for the shopkeeper. Add your Firebase UID to <code>NEXT_PUBLIC_OWNER_UIDS</code> (and the
            matching Firestore rule) to open it.
            {uid && (
              <>
                <br />
                Your current UID: <code className="break-all text-xs">{uid}</code>
              </>
            )}
          </p>
        </GlassCard>
      )}

      {status === "loading" && <GlassCard className="p-6 text-center text-sm text-ink-dim">Reading the ledgers…</GlassCard>}

      {status === "error" && (
        <GlassCard block="pink" className="p-6 text-center">
          <p className="display text-sm leading-relaxed">COULDN&apos;T READ THE LEDGERS</p>
          <p className="mt-2 text-sm text-ink-dim">
            The owner read rules are probably not deployed — see the Firestore rules block in the README.
          </p>
        </GlassCard>
      )}

      {status === "ready" && stats && (
        <div className="flex flex-col gap-4">
          {/* headline */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Players" value={stats.players} />
            <Stat label="Active today" value={stats.activeToday} />
            <Stat label="Active 7d" value={stats.active7d} />
            <Stat label="Stuck now" value={stats.stuckPlayers} warn={stats.stuckPlayers > 0} />
          </div>

          {/* funnel */}
          <GlassCard className="p-5">
            <p className="display text-xs leading-relaxed">🫙 New-player funnel {events.length === 0 && "(no events yet)"}</p>
            <div className="mt-3 flex flex-col gap-2">
              {stats.funnel.map((f) => (
                <div key={f.label} className="flex items-center gap-3">
                  <span className="w-36 shrink-0 text-xs text-ink-dim">{f.label}</span>
                  <div className="tint h-3 flex-1" style={{ border: "2px solid var(--outline)" }}>
                    <div className="h-full" style={{ width: `${f.pct}%`, background: "var(--brand-b)" }} />
                  </div>
                  <span className="display w-10 text-right text-[10px]">{f.count}</span>
                </div>
              ))}
            </div>
          </GlassCard>

          {/* where players are on the road */}
          <GlassCard className="p-5">
            <p className="display text-xs leading-relaxed">🗺️ Road progress (levels cleared)</p>
            <div className="mt-3 flex flex-col gap-2">
              {stats.roadBuckets.map((b) => (
                <div key={b.label} className="flex items-center gap-3">
                  <span className="w-36 shrink-0 text-xs text-ink-dim">{b.label}</span>
                  <div className="tint h-3 flex-1" style={{ border: "2px solid var(--outline)" }}>
                    <div className="h-full" style={{ width: `${b.pct}%`, background: "var(--block-blue)" }} />
                  </div>
                  <span className="display w-10 text-right text-[10px]">{b.count}</span>
                </div>
              ))}
            </div>
          </GlassCard>

          {/* stall reasons */}
          <GlassCard className="p-5">
            <p className="display text-xs leading-relaxed">⚠️ Stall signals</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-dim">
              <li>🧗 Bouncing off a level (3+ failed tries): <b>{stats.stuckOnLevel}</b> players</li>
              <li>🔑 Word-locked on the road right now: <b>{stats.wordLocked}</b> players</li>
              <li>💤 Quiet for 3+ days: <b>{stats.dormant}</b> players</li>
              <li>🩹 Carrying 3+ tricky words: <b>{stats.difficultPile}</b> players</li>
            </ul>
            {stats.stuckLevels.length > 0 && (
              <>
                <p className="display mt-4 text-[10px] text-ink-faint">MOST-BOUNCED LEVELS</p>
                <ul className="mt-1.5 space-y-1 text-xs text-ink-dim">
                  {stats.stuckLevels.map((l) => (
                    <li key={l.key}>
                      Level {l.index + 1} ({l.lang}) — {l.players} player{l.players === 1 ? "" : "s"} bouncing
                    </li>
                  ))}
                </ul>
              </>
            )}
          </GlassCard>

          {/* hardest words */}
          <GlassCard className="p-5">
            <p className="display text-xs leading-relaxed">🧱 Most-failed words (total lapses)</p>
            {stats.hardWords.length === 0 ? (
              <p className="mt-2 text-sm text-ink-faint">No lapses recorded yet.</p>
            ) : (
              <ul className="mt-3 grid grid-cols-1 gap-1.5 text-sm text-ink-dim sm:grid-cols-2">
                {stats.hardWords.map((w) => (
                  <li key={w.id} className="flex items-baseline justify-between gap-2">
                    <span className="truncate">
                      <b>{w.word}</b> <span className="text-ink-faint">{w.meaning}</span>
                    </span>
                    <span className="display shrink-0 text-[10px]">{w.lapses}×</span>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>

          {/* nudges */}
          <GlassCard className="p-5">
            <p className="display text-xs leading-relaxed">👋 Get-unstuck nudges</p>
            <p className="mt-2 text-sm text-ink-dim">
              Shown <b>{stats.nudgesShown}</b> · followed <b>{stats.nudgesFollowed}</b>
              {stats.nudgesShown > 0 && <> · {Math.round((stats.nudgesFollowed / stats.nudgesShown) * 100)}% follow-through</>}
            </p>
          </GlassCard>

          <p className="px-1 text-[11px] text-ink-faint">
            Snapshots: {users.length} learner docs · {events.length} events (latest {events.length === 2000 ? "2000 cap" : "all"}).
            Data stays in your Firestore — nothing leaves the project.
          </p>
        </div>
      )}
    </AppShell>
  );
}

function Stat({ label, value, warn }: { label: string; value: number; warn?: boolean }) {
  return (
    <GlassCard className="p-4 text-center">
      <p className={clsx("text-2xl font-bold", warn ? "text-bad" : "text-brand-a")}>{value}</p>
      <p className="mt-1 text-[10px] font-bold uppercase tracking-wide text-ink-dim">{label}</p>
    </GlassCard>
  );
}

function computeStats(users: UserDoc[], events: AnalyticsEvent[]) {
  if (users.length === 0 && events.length === 0) {
    return {
      players: 0, activeToday: 0, active7d: 0, stuckPlayers: 0,
      funnel: [] as { label: string; count: number; pct: number }[],
      roadBuckets: [] as { label: string; count: number; pct: number }[],
      stuckOnLevel: 0, wordLocked: 0, dormant: 0, difficultPile: 0,
      stuckLevels: [] as { key: string; lang: string; index: number; players: number }[],
      hardWords: [] as { id: string; word: string; meaning: string; lapses: number }[],
      nudgesShown: 0, nudgesFollowed: 0,
    };
  }

  const today = todayKey();
  const weekAgo = dayKeyOffset(-7);
  let activeToday = 0;
  let active7d = 0;
  let stuckOnLevel = 0;
  let wordLocked = 0;
  let dormant = 0;
  let difficultPile = 0;
  const stuckLevelMap = new Map<string, number>();
  const lapsesByWord = new Map<string, number>();

  for (const u of users) {
    const last = u.profile?.lastActiveDay ?? "";
    if (last === today) activeToday++;
    if (last >= weekAgo && last) active7d++;
    if (last && last < dayKeyOffset(-3)) dormant++;

    const prog = Object.values(u.progress ?? {});
    if (prog.filter((p) => p.difficult && !p.shelved).length >= 3) difficultPile++;
    for (const p of prog) {
      if (p.lapses > 0) lapsesByWord.set(p.wordId, (lapsesByWord.get(p.wordId) ?? 0) + p.lapses);
    }

    let isStuckOnLevel = false;
    let isWordLocked = false;
    for (const [lang, nodes] of Object.entries(u.levels ?? {})) {
      let frontier = 0;
      while ((nodes?.[frontier]?.stars ?? 0) >= 1) frontier++;
      const attempt = nodes?.[frontier];
      if (attempt && attempt.stars === 0 && attempt.attempts >= 3) {
        isStuckOnLevel = true;
        const key = `${lang}:${frontier}`;
        stuckLevelMap.set(key, (stuckLevelMap.get(key) ?? 0) + 1);
      }
      const collected = prog.filter((p) => p.lang === lang).length;
      if (Math.floor(frontier / 5) + 3 > collected && collected >= 3) isWordLocked = true;
    }
    if (isStuckOnLevel) stuckOnLevel++;
    if (isWordLocked) wordLocked++;
  }

  const count = (type: AnalyticsEvent["type"]) => events.filter((e) => e.type === type).length;
  const funnelRaw = [
    { label: "Landing visits", count: count("visit_landing") },
    { label: "Intro started", count: count("intro_start") },
    { label: "Intro finished", count: count("intro_finish") },
    { label: "Onboarded", count: count("onboard_done") },
    { label: "First level won", count: count("first_level_won") },
  ];
  const funnelMax = Math.max(1, ...funnelRaw.map((f) => f.count));
  const funnel = funnelRaw.map((f) => ({ ...f, pct: (f.count / funnelMax) * 100 }));

  const buckets = [
    { label: "0 (not started)", lo: 0, hi: 0 },
    { label: "1–5", lo: 1, hi: 5 },
    { label: "6–15", lo: 6, hi: 15 },
    { label: "16–40", lo: 16, hi: 40 },
    { label: "41+", lo: 41, hi: Infinity },
  ].map((b) => ({ label: b.label, count: 0, lo: b.lo, hi: b.hi }));
  for (const u of users) {
    let cleared = 0;
    for (const nodes of Object.values(u.levels ?? {})) {
      let f = 0;
      while ((nodes?.[f]?.stars ?? 0) >= 1) f++;
      cleared = Math.max(cleared, f);
    }
    const bucket = buckets.find((b) => cleared >= b.lo && cleared <= b.hi);
    if (bucket) bucket.count++;
  }
  const bucketMax = Math.max(1, ...buckets.map((b) => b.count));
  const roadBuckets = buckets.map((b) => ({ label: b.label, count: b.count, pct: (b.count / bucketMax) * 100 }));

  const hardWords = [...lapsesByWord.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([id, lapses]) => {
      const e = getEntry(id);
      return { id, word: e?.headword ?? id, meaning: e?.meaning ?? "", lapses };
    });

  const stuckLevels = [...stuckLevelMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([key, players]) => {
      const [lang, idx] = key.split(":");
      return { key, lang, index: parseInt(idx, 10), players };
    });

  return {
    players: users.length,
    activeToday,
    active7d,
    stuckPlayers: stuckOnLevel + wordLocked,
    funnel,
    roadBuckets,
    stuckOnLevel,
    wordLocked,
    dormant,
    difficultPile,
    stuckLevels,
    hardWords,
    nudgesShown: count("nudge_shown"),
    nudgesFollowed: count("nudge_followed"),
  };
}
