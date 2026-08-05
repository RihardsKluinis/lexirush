"use client";

import Link from "next/link";
import { GlassCard } from "@/components/ui/GlassCard";
import { useLexi } from "@/lib/store";
import { claimableMilestones, dayKeyOffset, flameStage, nextMilestone } from "@/lib/streaks";
import { todayKey } from "@/lib/random";
import { clsx } from "@/lib/clsx";

/** Home streak card — the cozy flame, this week at a glance, chest badge. */
export function StreakCard() {
  const profile = useLexi((s) => s.profile);
  const days = useLexi((s) => s.days);

  const stage = flameStage(profile.streakDays);
  const claimable = claimableMilestones(profile);
  const next = nextMilestone(profile.streakDays);
  const graced = profile.streakGraceDays ?? [];
  const today = todayKey();

  // this week, Monday-first
  const monOffset = (new Date().getDay() + 6) % 7;
  const week = Array.from({ length: 7 }, (_, i) => {
    const day = dayKeyOffset(i - monOffset);
    const stats = days[day];
    const active = !!stats && (stats.learned > 0 || stats.reviews > 0 || stats.xp > 0);
    return { day, active, gracedDay: graced.includes(day), future: day > today, isToday: day === today };
  });

  return (
    <Link href="/streak" className="block">
      <GlassCard className="pressable relative flex items-center gap-4 p-5 hover:bg-void-3">
        <span className="text-4xl" aria-hidden>
          {stage.emoji}
        </span>
        <div className="min-w-0 flex-1">
          <p className="display text-xs leading-relaxed">
            {profile.streakDays > 0 ? (
              <>
                {profile.streakDays} {profile.streakDays === 1 ? "DAY" : "DAYS"} RUNNING · {stage.name.toUpperCase()}
              </>
            ) : (
              "START A LITTLE STREAK"
            )}
          </p>
          <div className="mt-2 flex items-center gap-1.5" aria-hidden>
            {week.map((d) => (
              <span
                key={d.day}
                className={clsx(
                  "flex h-4 w-4 items-center justify-center rounded-full border text-[8px] leading-none",
                  d.isToday ? "border-[var(--outline)]" : "border-[var(--glass-border-soft)]",
                  d.active ? "bg-[var(--block-pink)]" : d.future ? "bg-transparent" : "bg-void-3"
                )}
              >
                {d.gracedDay ? "☂" : ""}
              </span>
            ))}
            <span className="display ml-1 text-[8px] text-ink-faint">THIS WEEK</span>
          </div>
          <p className="mt-1.5 text-[11px] text-ink-faint">
            {next
              ? `${next.emoji} chest at ${next.days} days`
              : "every chest opened — legendary dedication"}
          </p>
        </div>
        {claimable.length > 0 ? (
          <span className="display animate-pulse rounded-full bg-void px-2.5 py-1.5 text-[9px] text-brand-b" style={{ border: "2px solid var(--outline)" }}>
            {claimable[0].emoji} OPEN
          </span>
        ) : (
          <span className="text-brand-a" aria-hidden>
            →
          </span>
        )}
      </GlassCard>
    </Link>
  );
}
