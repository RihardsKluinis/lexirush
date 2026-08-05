"use client";

import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressRing } from "@/components/ui/ProgressRing";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, useLexi } from "@/lib/store";
import {
  ARCADE_GAMES,
  ArcadeGameMeta,
  arcadeRank,
  dailyQuests,
  featuredGame,
  Quest,
  QuestCtx,
  scoresToday,
  totalArcadePoints,
} from "@/lib/arcade";
import { albumProgress, COLLECTIONS, PULL_COST, unlockedCollections } from "@/lib/gacha";
import { LANGUAGE_META } from "@/lib/types";
import { todayKey } from "@/lib/random";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";
import { ScriptToggle } from "@/components/ScriptToggle";

export default function GamesHub() {
  const ready = useRequireOnboarding();
  const progress = useLexi((s) => s.progress);
  const scores = useLexi((s) => s.scores);
  const days = useLexi((s) => s.days);
  const questsClaimed = useLexi((s) => s.questsClaimed);
  const claimQuest = useLexi((s) => s.claimQuest);
  const coins = useLexi((s) => s.coins);
  const stickers = useLexi((s) => s.stickers);
  const lang = useLexi((s) => s.profile.lastActiveLang);

  if (!ready) return null;
  const meta = LANGUAGE_META[lang];
  const unlock = gamesUnlocked(progress, lang);

  const day = todayKey();
  const featured = featuredGame(day);
  const todayScores = scoresToday(scores, day);
  const questCtx: QuestCtx = {
    todayScores,
    todayXp: days[day]?.xp ?? 0,
    featured: featured.id,
  };
  const quests = dailyQuests(day);
  const claimed = questsClaimed[day] ?? [];

  const totalPts = totalArcadePoints(scores);
  const { rank, next, progress: rankProgress } = arcadeRank(totalPts);
  const album = albumProgress(stickers);

  const claim = (q: Quest) => {
    claimQuest(day, q.id, q.xp);
    sfx.fanfare();
  };

  return (
    <AppShell accentClass={meta.accentClass}>
      <PageHeader
        title="The arcade"
        subtitle={`Playing in ${meta.name} — only words from your shelf`}
        backHref="/home"
        right={<ScriptToggle lang={lang} size="sm" />}
      />

      {/* ── arcade rank + wallet ── */}
      <GlassCard className="mb-4 p-5">
        <div className="flex items-center gap-4">
          <ProgressRing value={rankProgress} size={76} label={rank.emoji} sub={next ? `${Math.round(rankProgress * 100)}%` : "MAX"} />
          <div className="min-w-0 flex-1">
            <p className="display text-xs leading-relaxed text-brand-b">{rank.title}</p>
            <p className="mt-1 text-sm text-ink-dim">
              {totalPts} arcade points
              {next ? ` — ${next.at - totalPts} to ${next.emoji} ${next.title}` : " — the machines bow to you"}
            </p>
            <p className="display mt-2 text-[9px] text-ink-faint">
              TODAY: {todayScores.length} RUN{todayScores.length === 1 ? "" : "S"} ·{" "}
              {todayScores.reduce((a, s) => a + s.score, 0)} PTS ·{" "}
              <span className="text-brand-b">🪙 {coins}</span>
            </p>
          </div>
        </div>
      </GlassCard>

      {!unlock.unlocked && (
        <GlassCard block="pink" className="mb-4 p-5">
          <p className="display text-xs leading-relaxed">🔒 Two words and you&apos;re in</p>
          <p className="mt-1 text-sm text-ink-dim">
            Collect {unlock.needWords} {meta.name} words and the arcade opens — you have {unlock.wordsLearned} so
            far. No reviews required.
          </p>
          <Link href={`/learn/${lang}`} className="mt-4 inline-block">
            <GlowButton size="sm">Go pick words →</GlowButton>
          </Link>
        </GlassCard>
      )}

      {/* ── daily quests ── */}
      <GlassCard className="mb-4 p-5">
        <div className="flex items-baseline justify-between">
          <p className="display text-xs leading-relaxed">📋 Daily quests</p>
          <p className="display text-[9px] text-ink-faint">RESET AT MIDNIGHT</p>
        </div>
        <div className="mt-3 flex flex-col gap-3">
          {quests.map((q) => {
            const cur = Math.min(q.target, q.progress(questCtx));
            const done = cur >= q.target;
            const isClaimed = claimed.includes(q.id);
            return (
              <div key={q.id} className="flex items-center gap-3">
                <span className="text-xl" aria-hidden>
                  {q.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={clsx("text-sm leading-tight", isClaimed ? "text-ink-faint line-through" : "text-ink-dim")}>
                    {q.title}
                  </p>
                  <div className="tint mt-1.5 h-2.5" style={{ border: "2px solid var(--outline)" }}>
                    <div
                      className="h-full"
                      style={{
                        width: `${(cur / q.target) * 100}%`,
                        background: done ? "var(--good)" : "var(--brand-b)",
                        transition: "width 300ms steps(4, end)",
                      }}
                    />
                  </div>
                </div>
                {isClaimed ? (
                  <span className="display text-[9px] text-ink-faint">DONE ✓</span>
                ) : done ? (
                  <GlowButton size="sm" onClick={() => claim(q)} className="animate-pulse">
                    +{q.xp} XP
                  </GlowButton>
                ) : (
                  <span className="display text-[9px] text-ink-faint">
                    {q.target > 1 ? `${cur}/${q.target}` : `+${q.xp} XP`}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </GlassCard>

      {/* ── featured cabinet ── */}
      {(() => {
        const card = (
          <GlassCard bright glow className={clsx("mb-4 p-5", !unlock.unlocked && "opacity-55", unlock.unlocked && "pressable")}>
            <div className="flex items-center gap-4">
              <span className="text-4xl" aria-hidden>
                {featured.emoji}
              </span>
              <div className="min-w-0 flex-1">
                <p className="display text-[9px] uppercase">⭐ Featured today</p>
                <p className="display mt-0.5 text-sm leading-relaxed">{featured.title}</p>
                <p className="mt-0.5 text-sm text-ink-dim">{featured.hook} — quest XP waiting.</p>
              </div>
              {unlock.unlocked && <span aria-hidden>→</span>}
            </div>
          </GlassCard>
        );
        return unlock.unlocked ? (
          <Link href={featured.href} className="block">
            {card}
          </Link>
        ) : (
          <div>{card}</div>
        );
      })()}

      {/* ── the gacha corner ── */}
      <Link href="/games/gacha" className="block">
        <GlassCard block="coral" glow className="pressable mb-4 p-5">
          <div className="flex items-center gap-4">
            <span className="text-4xl" aria-hidden>
              🎰
            </span>
            <div className="min-w-0 flex-1">
              <p className="display text-[9px] uppercase">Spend your coins</p>
              <p className="display mt-0.5 text-sm leading-relaxed">THE GACHA CORNER</p>
              <p className="mt-0.5 text-sm text-ink-dim">
                🪙 {coins} coins · {unlockedMachines(stickers)} of {COLLECTIONS.length} machines on · stickers{" "}
                {album.owned}/{album.total}
                {coins >= PULL_COST ? " · a crank is ready!" : ""}
              </p>
            </div>
            <span aria-hidden>→</span>
          </div>
        </GlassCard>
      </Link>

      {/* ── the cabinets ── */}
      <div className="grid grid-cols-2 gap-3">
        {ARCADE_GAMES.map((g) => (
          <GameTile key={g.id} game={g} locked={!unlock.unlocked} isFeatured={g.id === featured.id} />
        ))}
      </div>

      <p className="mt-6 px-1 text-xs text-ink-faint">
        Games only quiz words you&apos;ve collected in {meta.name} — never strangers. Switch language from Home to play
        with a different shelf.
      </p>
    </AppShell>
  );
}

function unlockedMachines(stickers: Record<string, number>): number {
  return unlockedCollections(stickers).length;
}

function GameTile({ game, locked, isFeatured }: { game: ArcadeGameMeta; locked: boolean; isFeatured: boolean }) {
  const scores = useLexi((s) => s.scores);
  const best = bestScore(scores, game.id);
  const tile = (
    <GlassCard block={game.block} className={clsx("pressable relative h-full overflow-hidden p-4", locked && "opacity-55")}>
      {(game.isNew || isFeatured) && !locked && (
        <span className={clsx("display absolute right-2 top-2 text-[8px]", isFeatured ? "pop-text" : "")}>
          {isFeatured ? "⭐ TODAY" : "NEW!"}
        </span>
      )}
      <span className="text-3xl" aria-hidden>
        {locked ? "🔒" : game.emoji}
      </span>
      <p className="display mt-2 text-[10px] leading-relaxed">{game.title}</p>
      <p className="mt-0.5 truncate text-xs text-ink-dim">{locked ? "Locked" : game.hook}</p>
      <p className="mt-1.5 text-[11px] font-bold text-ink-dim">
        {locked ? "" : best ? `Best ${best.score}` : "No runs yet"}
      </p>
    </GlassCard>
  );
  return locked ? <div>{tile}</div> : <Link href={game.href}>{tile}</Link>;
}
