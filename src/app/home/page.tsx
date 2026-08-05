"use client";

import { useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { StreakCard } from "@/components/StreakCard";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, dueWords, gamesUnlocked, learnedCount, shelvedCount, useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import { LANGUAGE_META, LANGUAGES } from "@/lib/types";
import { LEVELS_PER_WORD, levelSpec, mapSummary } from "@/lib/levels";
import { gameMeta } from "@/lib/arcade";
import { detectNudges } from "@/lib/stuck";
import { logEvent } from "@/lib/analytics";
import { flameStage } from "@/lib/streaks";
import { todayKey } from "@/lib/random";
import { clsx } from "@/lib/clsx";
import { Mascot } from "@/components/Mascot";

export default function HomePage() {
  const ready = useRequireOnboarding();
  const profile = useLexi((s) => s.profile);
  const progress = useLexi((s) => s.progress);
  const days = useLexi((s) => s.days);
  const scores = useLexi((s) => s.scores);
  const levels = useLexi((s) => s.levels);
  const setLastActiveLang = useLexi((s) => s.setLastActiveLang);

  const lang = profile.lastActiveLang;
  const total = entriesForLang(lang).length;
  const nudges = ready
    ? detectNudges({ lang, profile, progress, levels, vocabTotal: total })
    : [];
  const nudge = nudges[0] ?? null;

  // one "shown" event per nudge per day — enough signal, no spam
  useEffect(() => {
    if (!nudge) return;
    const key = `lexirush:nudge:${nudge.id}:${todayKey()}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    logEvent("nudge_shown", { lang, data: { nudge: nudge.id } });
  }, [nudge, lang]);

  if (!ready) return <ShellSkeleton />;

  const meta = LANGUAGE_META[lang];
  const today = days[todayKey()] ?? { learned: 0, reviews: 0, xp: 0 };
  const due = dueWords(progress, lang);
  const collected = learnedCount(progress, lang);
  const onShelf = shelvedCount(progress, lang);
  const unlock = gamesUnlocked(progress, lang);
  const towerBest = bestScore(scores, "tower");
  const armyBest = bestScore(scores, "army");
  const summary = mapSummary(levels[lang], collected, total);
  const nextGame = gameMeta(levelSpec(lang, summary.next).game);
  const stage = flameStage(profile.streakDays);

  return (
    <AppShell accentClass={meta.accentClass}>
      {/* header */}
      <header className="mb-6 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base text-ink-faint">{greeting()},</p>
          <h1 className="display truncate text-lg text-brand-a leading-relaxed">{profile.name || "Learner"}</h1>
          {profile.streakDays > 1 && (
            <p className="display mt-1 text-[9px] text-brand-b">
              {stage.emoji} {profile.streakDays} DAYS RUNNING
            </p>
          )}
        </div>
        <Mascot size={64} />
      </header>

      {/* language switcher */}
      <div className="mb-5 flex gap-2" role="tablist" aria-label="Active language">
        {LANGUAGES.map((code) => {
          const m = LANGUAGE_META[code];
          const active = code === lang;
          return (
            <button
              key={code}
              role="tab"
              aria-selected={active}
              onClick={() => setLastActiveLang(code)}
              className={clsx(
                m.accentClass,
                "pressable flex-1 rounded-2xl border-[1.5px] border-glass-border px-3 py-2.5 text-center",
                active ? "glass-bright edge-glow" : "bg-glass text-ink-dim hover:bg-void-2"
              )}
            >
              <span className={clsx("display block text-base font-bold leading-none", m.fontClass)} aria-hidden>
                {m.nativeName}
              </span>
              <span className="mt-1 block text-[11px] font-bold tracking-wide">{m.name}</span>
            </button>
          );
        })}
      </div>

      {/* today, in shop terms */}
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
        <GlassCard block="pink" className="relative overflow-hidden p-6">
          <p className="display text-[9px] uppercase tracking-[0.18em] text-brand-a">Today's ledger</p>
          <p className="mt-2 text-3xl font-bold leading-tight">
            {today.learned === 0 ? (
              <>Fresh page — nothing picked up yet</>
            ) : (
              <>
                {today.learned} new {today.learned === 1 ? "piece" : "pieces"} in
              </>
            )}
          </p>
          <p className="mt-1.5 text-sm text-ink-dim">
            {collected} of {total} {meta.name} words collected · {onShelf} on the shelf
          </p>
          <div
            aria-hidden
            className="absolute -right-8 -bottom-10 h-32 w-32 rounded-full opacity-50"
            style={{ background: "var(--block-coral)" }}
          />
        </GlassCard>
      </motion.div>

      {/* streak */}
      <div className="mt-4">
        <StreakCard />
      </div>

      {/* get-unstuck nudge */}
      {nudge && (
        <Link
          href={nudge.href}
          className="mt-4 block"
          onClick={() => logEvent("nudge_followed", { lang, data: { nudge: nudge.id } })}
        >
          <GlassCard block="yellow" className="pressable flex items-center gap-4 p-4">
            <span className="text-2xl" aria-hidden>
              {nudge.icon}
            </span>
            <div className="min-w-0 flex-1">
              <p className="display text-[11px] leading-relaxed">{nudge.title}</p>
              <p className="mt-0.5 text-xs text-ink-dim">{nudge.body}</p>
            </div>
            <span className="display shrink-0 text-[9px] text-brand-a">{nudge.cta} →</span>
          </GlassCard>
        </Link>
      )}

      {/* the two actions */}
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Link href={`/learn/${lang}`}>
          <GlassCard accent className="pressable h-full p-5 edge-glow">
            <p className="display text-[8px] uppercase tracking-[0.16em] opacity-70">Browse</p>
            <p className="display mt-2 text-sm leading-relaxed">NEW WORDS</p>
            <p className="mt-1.5 text-xs opacity-70">one by one, stop whenever</p>
            <span className="mt-3 inline-flex h-9 w-9 items-center justify-center rounded-full bg-void text-brand-a" aria-hidden>
              →
            </span>
          </GlassCard>
        </Link>
        <Link href={`/review/${lang}`}>
          <GlassCard block="yellow" className="pressable h-full p-5">
            <p className="display text-[8px] uppercase tracking-[0.16em] text-ink-dim">Keep fresh</p>
            <p className="display mt-2 text-sm leading-relaxed">PRACTICE</p>
            <p className="mt-1.5 text-xs text-ink-dim">
              {due.length > 0
                ? `${due.length} ${due.length === 1 ? "word wants" : "words want"} attention`
                : collected > 0
                  ? "all polished — free practice open"
                  : "collect words to practice"}
            </p>
            <span className="mt-3 inline-flex h-9 w-9 items-center justify-center rounded-full border-[1.5px] border-glass-border bg-glass text-brand-a" aria-hidden>
              →
            </span>
          </GlassCard>
        </Link>
      </div>

      {/* the word road */}
      <Link href="/levels" className="mt-4 block">
        <GlassCard block="blue" className="pressable flex items-center gap-4 p-5">
          <span className="text-3xl" aria-hidden>
            {summary.nextState === "open" ? nextGame.emoji : "🗺️"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="display text-xs leading-relaxed">THE WORD ROAD</p>
            <p className="text-xs text-ink-dim">
              {collected < 3
                ? `opens at 3 words — every word lays ${LEVELS_PER_WORD} levels`
                : summary.nextState === "open"
                  ? `level ${summary.next + 1} ready: ${nextGame.title} · ⭐ ${summary.stars}`
                  : `${summary.wordsNeeded} ${summary.wordsNeeded === 1 ? "word" : "words"} to open level ${
                      summary.next + 1
                    } · ⭐ ${summary.stars}`}
            </p>
          </div>
          <span className="text-brand-a" aria-hidden>
            →
          </span>
        </GlassCard>
      </Link>

      {/* collection teaser */}
      <Link href="/collection" className="mt-4 block">
        <GlassCard className="pressable flex items-center gap-4 p-5 hover:bg-void-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl block-blue border-[1.5px] border-glass-border text-xl" aria-hidden>
            🗄️
          </span>
          <div className="min-w-0 flex-1">
            <p className="display text-xs leading-relaxed">YOUR SHELF</p>
            <p className="text-xs text-ink-faint">
              {collected === 0 ? "empty so far — go pick something up" : `${collected} ${collected === 1 ? "word" : "words"} and counting`}
            </p>
          </div>
          <span className="text-brand-a" aria-hidden>
            →
          </span>
        </GlassCard>
      </Link>

      {/* games */}
      <section className="mt-7">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="display text-sm text-brand-a">THE PLAYROOM</h2>
          <Link href="/games" className="text-xs font-bold text-ink-faint hover:text-brand-a">
            All games →
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <GameTile
            href="/games/tower"
            locked={!unlock.unlocked}
            title="Tower Stack"
            icon="🗼"
            metric={towerBest ? `Best: ${towerBest.score} pts` : "No runs yet"}
            block="blue"
          />
          <GameTile
            href="/games/army"
            locked={!unlock.unlocked}
            title="Word Army"
            icon="⚔️"
            metric={armyBest ? `Best: ${armyBest.score} strong` : "No runs yet"}
            block="lilac"
          />
        </div>
        {!unlock.unlocked && (
          <p className="mt-2.5 px-1 text-xs text-ink-faint">
            Collect {unlock.needWords} {meta.name} words to open the playroom — you have {unlock.wordsLearned}. Games
            only ever quiz words from your own shelf.
          </p>
        )}
      </section>
    </AppShell>
  );
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return "Up late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function GameTile({
  href,
  title,
  icon,
  metric,
  locked,
  block,
}: {
  href: string;
  title: string;
  icon: string;
  metric: string;
  locked: boolean;
  block: "blue" | "lilac";
}) {
  const inner = (
    <GlassCard block={block} className={clsx("pressable relative h-full p-5", locked && "opacity-55")}>
      <span className="text-2xl" aria-hidden>
        {locked ? "🔒" : icon}
      </span>
      <p className="display mt-2 text-[10px] leading-relaxed">{title}</p>
      <p className="mt-0.5 text-xs text-ink-dim">{locked ? "Locked" : metric}</p>
    </GlassCard>
  );
  return locked ? <div aria-disabled>{inner}</div> : <Link href={href}>{inner}</Link>;
}

function ShellSkeleton() {
  return (
    <AppShell tabs={false}>
      <div className="mt-8 space-y-4">
        <div className="skeleton h-16" />
        <div className="skeleton h-36" />
        <div className="grid grid-cols-2 gap-3">
          <div className="skeleton h-28" />
          <div className="skeleton h-28" />
        </div>
      </div>
    </AppShell>
  );
}
