"use client";

import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Mascot } from "@/components/Mascot";
import { useRequireOnboarding } from "@/lib/hooks";
import { useLexi } from "@/lib/store";
import {
  COLLECTIONS,
  MAX_COPIES,
  albumProgress,
  collectionComplete,
  collectionMaxed,
  collectionProgress,
  isCollectionUnlocked,
} from "@/lib/gacha";
import { clsx } from "@/lib/clsx";

/**
 * The gacha corner — a hall of capsule machines, one per sticker
 * collection. Finish an album and the next machine hums to life.
 */

export default function GachaCorner() {
  const ready = useRequireOnboarding();
  const coins = useLexi((s) => s.coins);
  const stickers = useLexi((s) => s.stickers);

  if (!ready) return null;
  const album = albumProgress(stickers);

  return (
    <AppShell accentClass="lang-ja">
      <PageHeader title="The gacha corner" subtitle="One album per machine — fill one, power the next" backHref="/games" />

      {/* wallet */}
      <GlassCard className="mb-4 flex items-center justify-between p-4">
        <p className="display text-xs">
          🪙 <span className="text-brand-b">{coins}</span> COINS
        </p>
        <p className="display text-[10px] text-ink-faint">
          ALL ALBUMS {album.owned}/{album.total}
        </p>
      </GlassCard>

      <div className="flex flex-col gap-3">
        {COLLECTIONS.map((c, i) => {
          const unlocked = isCollectionUnlocked(c.id, stickers);
          const prog = collectionProgress(c, stickers);
          const complete = collectionComplete(c, stickers);
          const maxed = collectionMaxed(c, stickers);
          const prev = COLLECTIONS[i - 1];

          if (!unlocked) {
            const prevProg = prev ? collectionProgress(prev, stickers) : null;
            return (
              <GlassCard key={c.id} className="p-5 opacity-60">
                <div className="flex items-center gap-4">
                  <span className="text-4xl grayscale" aria-hidden>
                    🔌
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="display text-sm leading-relaxed">{c.machine}</p>
                    <p className="mt-0.5 text-sm text-ink-dim">
                      Powers on when the <span className="font-bold">{prev?.name}</span> album is complete
                      {prevProg ? ` — ${prevProg.owned}/${prevProg.total} so far` : ""}.
                    </p>
                  </div>
                  <span aria-hidden>🔒</span>
                </div>
              </GlassCard>
            );
          }

          return (
            <Link key={c.id} href={`/games/gacha/${c.id}`} className="block">
              <GlassCard block={c.block} glow={!complete} className="pressable p-5">
                <div className="flex items-center gap-4">
                  <span className="text-4xl" aria-hidden>
                    {c.emoji}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="display text-sm leading-relaxed">{c.machine}</p>
                      <p className="display text-[10px]">
                        {maxed ? "SOLD OUT" : complete ? "COMPLETE ✓" : `${prog.owned}/${prog.total}`}
                      </p>
                    </div>
                    <p className="mt-0.5 text-sm text-ink-dim">{c.blurb}</p>
                    {/* album bar */}
                    <div className="tint mt-2 h-2.5" style={{ border: "2px solid var(--outline)" }}>
                      <div
                        className="h-full"
                        style={{
                          width: `${(prog.owned / prog.total) * 100}%`,
                          background: complete ? "var(--good)" : "var(--brand-b)",
                        }}
                      />
                    </div>
                    <p className="display mt-1.5 text-[9px] text-ink-faint">
                      {c.cost} 🪙 PER CRANK · DUPES CAP AT {MAX_COPIES}× THEN REROLL
                    </p>
                  </div>
                  <span aria-hidden>→</span>
                </div>
              </GlassCard>
            </Link>
          );
        })}
      </div>

      <GlassCard className={clsx("mt-4 flex items-center gap-4 p-4")}>
        <Mascot size={44} />
        <p className="text-xs text-ink-faint">
          Coins drop from every finished run, every correct review and every level star. No sticker can pass{" "}
          {MAX_COPIES} copies — the machine rerolls it, so an album never stalls on one stubborn capsule.
        </p>
      </GlassCard>

      <Link href="/games" className="mt-4 block">
        <GlowButton variant="glass" full>
          ← BACK TO ARCADE
        </GlowButton>
      </Link>
    </AppShell>
  );
}
