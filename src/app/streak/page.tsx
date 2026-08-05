"use client";

import { motion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Mascot } from "@/components/Mascot";
import { useRequireOnboarding } from "@/lib/hooks";
import { useLexi } from "@/lib/store";
import {
  STREAK_MILESTONES,
  flameStage,
  graceAvailable,
  nextMilestone,
  streakCalendar,
} from "@/lib/streaks";
import { logEvent } from "@/lib/analytics";
import { LANGUAGE_META } from "@/lib/types";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Days running — the streak room. A calendar that shows, chests that
 * pay, an umbrella that forgives. No guilt anywhere in this room.
 */

export default function StreakPage() {
  const ready = useRequireOnboarding();
  const profile = useLexi((s) => s.profile);
  const days = useLexi((s) => s.days);
  const claimStreakMilestone = useLexi((s) => s.claimStreakMilestone);

  if (!ready) return null;

  const meta = LANGUAGE_META[profile.lastActiveLang];
  const stage = flameStage(profile.streakDays);
  const next = nextMilestone(profile.streakDays);
  const claimed = profile.streakMilestonesClaimed ?? [];
  const graced = profile.streakGraceDays ?? [];
  const calendar = streakCalendar(days, graced, 8);
  const graceReady = graceAvailable(profile);

  const openChest = (daysAt: number) => {
    claimStreakMilestone(daysAt);
    logEvent("streak_milestone", { data: { days: daysAt } });
    sfx.fanfare();
  };

  return (
    <AppShell accentClass={meta.accentClass}>
      <PageHeader title="Days running" subtitle="Show up, the flame grows — that's the whole deal" backHref="/home" />

      {/* the flame */}
      <GlassCard block="pink" className="relative overflow-hidden p-6 text-center">
        <motion.p
          key={stage.emoji}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 16 }}
          className="text-6xl"
          aria-hidden
        >
          {stage.emoji}
        </motion.p>
        <p className="display mt-3 text-xl leading-relaxed">
          {profile.streakDays} {profile.streakDays === 1 ? "DAY" : "DAYS"}
        </p>
        <p className="display mt-1 text-[10px] text-ink-dim">{stage.name.toUpperCase()} FLAME</p>
        {next && (
          <p className="mt-3 text-sm text-ink-dim">
            {next.emoji} next chest at <span className="font-bold">{next.days} days</span> — {next.days - profile.streakDays}{" "}
            to go
          </p>
        )}
      </GlassCard>

      {/* grace */}
      <GlassCard className="mt-4 flex items-center gap-4 p-4">
        <span className="text-2xl" aria-hidden>
          ☂️
        </span>
        <p className="text-xs text-ink-dim">
          <span className="font-bold">One quiet day a week is covered.</span>{" "}
          {graceReady
            ? "Miss a day and the streak quietly holds — the umbrella has you."
            : "The umbrella was used recently — it reopens after a week of visits."}
        </p>
      </GlassCard>

      {/* chests */}
      <GlassCard className="mt-4 p-5">
        <p className="display text-xs leading-relaxed">🎁 Streak chests</p>
        <div className="mt-3 flex flex-col gap-3">
          {STREAK_MILESTONES.map((m) => {
            const isClaimed = claimed.includes(m.days);
            const canOpen = !isClaimed && profile.streakDays >= m.days;
            return (
              <div key={m.days} className="flex items-center gap-3">
                <span className={clsx("text-2xl", !canOpen && !isClaimed && "opacity-40 grayscale")} aria-hidden>
                  {m.emoji}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={clsx("text-sm leading-tight", isClaimed ? "text-ink-faint line-through" : "text-ink-dim")}>
                    {m.label} — {m.days} days
                  </p>
                  <p className="text-[11px] text-ink-faint">
                    {m.coins} 🪙 + {m.xp} XP
                  </p>
                </div>
                {isClaimed ? (
                  <span className="display text-[9px] text-ink-faint">OPENED ✓</span>
                ) : canOpen ? (
                  <GlowButton size="sm" onClick={() => openChest(m.days)} className="animate-pulse">
                    OPEN
                  </GlowButton>
                ) : (
                  <span className="display text-[9px] text-ink-faint">AT {m.days}D</span>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-ink-faint">A fresh streak makes every chest earnable again.</p>
      </GlassCard>

      {/* calendar */}
      <GlassCard className="mt-4 p-5">
        <p className="display text-xs leading-relaxed">🗓️ The last 8 weeks</p>
        <div className="mt-3 grid grid-cols-7 gap-1.5 text-center">
          {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
            <span key={i} className="display text-[8px] text-ink-faint">
              {d}
            </span>
          ))}
          {calendar.flat().map((cell) => (
            <span
              key={cell.day}
              title={cell.day}
              aria-label={`${cell.day}: ${cell.state}`}
              className={clsx(
                "mx-auto flex h-6 w-6 items-center justify-center rounded-lg border text-[10px] leading-none",
                cell.isToday ? "border-[var(--outline)]" : "border-[var(--glass-border-soft)]",
                cell.state === "active" && "bg-[var(--block-pink)]",
                cell.state === "quiet" && "bg-void-3 opacity-60",
                cell.state === "future" && "opacity-25"
              )}
            >
              {cell.state === "graced" ? "☂️" : cell.state === "active" ? "●" : ""}
            </span>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-ink-faint">
          ● a day you visited · ☂️ a quiet day the umbrella covered · empty days are just empty days — the shelf keeps
          everything either way.
        </p>
      </GlassCard>

      <div className="mt-4 flex items-center gap-4 px-2">
        <Mascot size={44} />
        <p className="text-xs text-ink-faint">
          Streaks here only ever add — coins, chests, a bigger flame. Missing days costs nothing you&apos;ve already
          earned.
        </p>
      </div>
    </AppShell>
  );
}
