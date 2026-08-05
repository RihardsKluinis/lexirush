"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Mascot } from "@/components/Mascot";
import { PixelBurst } from "@/components/Juice";
import { useRequireOnboarding } from "@/lib/hooks";
import { useLexi } from "@/lib/store";
import { albumProgress, PULL_COST, RARITY, rollSticker, Sticker, STICKERS } from "@/lib/gacha";
import { hashSeed, mulberry32 } from "@/lib/random";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Pip Gacha — the capsule machine.
 *
 * Coins drop from every finished run and every correct review; one crank
 * buys one capsule. Stickers land in the album (empty slots included, so
 * the "gotta fill it" itch is real); duplicates convert to XP by rarity.
 */

type Stage = "idle" | "cranking" | "capsule" | "reveal";

const CAPSULE_DOTS = Array.from({ length: 14 }, (_, i) => {
  const r = mulberry32(hashSeed(`capsule-${i}`));
  return { left: 12 + r() * 72, top: 12 + r() * 55, hue: ["#ff9ad5", "#ffd24a", "#7cb8ff", "#c39bff", "#7ce8c3"][i % 5] };
});

export default function PipGacha() {
  const ready = useRequireOnboarding();
  const coins = useLexi((s) => s.coins);
  const stickers = useLexi((s) => s.stickers);
  const redeemPull = useLexi((s) => s.redeemPull);

  const [stage, setStage] = useState<Stage>("idle");
  const [won, setWon] = useState<Sticker | null>(null);
  const [wasDup, setWasDup] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  if (!ready) return null;
  const album = albumProgress(stickers);
  const canPull = coins >= PULL_COST && stage === "idle";
  const wonCount = won ? (stickers[won.id] ?? 0) : 0;

  const crank = () => {
    if (!canPull) return;
    const sticker = rollSticker();
    setWon(sticker);
    setWasDup((stickers[sticker.id] ?? 0) > 0);
    redeemPull(PULL_COST, sticker.id, RARITY[sticker.rarity].dupXp);
    setStage("cranking");
    [0, 140, 280, 420].forEach((d) => timers.current.push(setTimeout(() => sfx.tick(), d)));
    timers.current.push(
      setTimeout(() => {
        sfx.stack();
        setStage("capsule");
      }, 650)
    );
  };

  const openCapsule = () => {
    if (stage !== "capsule" || !won) return;
    if (won.rarity === "legendary") sfx.fanfare();
    else if (won.rarity === "epic") sfx.levelUp();
    else sfx.pop();
    setStage("reveal");
  };

  const done = () => {
    setStage("idle");
    setWon(null);
  };

  return (
    <AppShell accentClass="lang-ja">
      <PageHeader title="Pip Gacha" subtitle="Crank coins into stickers — fill the album" backHref="/games" />

      {/* wallet */}
      <GlassCard className="mb-4 flex items-center justify-between p-4">
        <p className="display text-xs">
          🪙 <span className="text-brand-b">{coins}</span> COINS
        </p>
        <p className="text-xs text-ink-faint">Runs & correct reviews pay coins · crank costs {PULL_COST}</p>
      </GlassCard>

      {/* the machine */}
      <GlassCard block="pink" className="relative overflow-hidden p-5 text-center">
        <div className={clsx("mx-auto w-56", stage === "cranking" && "px-shake")}>
          {/* glass dome full of capsules */}
          <div
            className="relative mx-auto h-40 w-52 overflow-hidden"
            style={{
              border: "3px solid var(--outline)",
              borderRadius: "9999px 9999px 0 0",
              background: "linear-gradient(to bottom, rgba(255,255,255,0.5), rgba(255,255,255,0.15))",
            }}
          >
            {CAPSULE_DOTS.map((c, i) => (
              <span
                key={i}
                className="absolute h-7 w-7 rounded-full"
                style={{
                  left: `${c.left}%`,
                  top: `${c.top}%`,
                  background: `linear-gradient(to bottom, ${c.hue} 50%, #fdf2ff 50%)`,
                  border: "2px solid var(--outline)",
                }}
                aria-hidden
              />
            ))}
            <Mascot size={44} className="absolute bottom-1 left-1/2 -translate-x-1/2" bounce={stage === "idle"} />
          </div>
          {/* machine body */}
          <div
            className="mx-auto flex h-24 w-52 flex-col items-center justify-center gap-1"
            style={{ background: "var(--block-coral)", border: "3px solid var(--outline)", boxShadow: "0 5px 0 0 var(--outline)" }}
          >
            <span className="display text-[10px]" style={{ color: "var(--ink-on-block)" }}>
              PIP GACHA
            </span>
            {/* capsule slot */}
            <div className="relative flex h-12 w-16 items-center justify-center" style={{ background: "#1a0b24", border: "3px solid var(--outline)" }}>
              <AnimatePresence>
                {stage === "capsule" && won && (
                  <motion.button
                    initial={{ y: -34, scale: 0.6 }}
                    animate={{ y: 0, scale: 1 }}
                    exit={{ scale: 1.6, opacity: 0 }}
                    transition={{ type: "spring", stiffness: 400, damping: 14 }}
                    onClick={openCapsule}
                    aria-label="Open the capsule"
                    className="pressable h-9 w-9 rounded-full"
                    style={{
                      background: `linear-gradient(to bottom, ${RARITY[won.rarity].color} 50%, #fdf2ff 50%)`,
                      border: "2px solid var(--outline)",
                    }}
                  />
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        {stage === "capsule" && <p className="pop-text display mt-3 animate-pulse text-[11px]">TAP THE CAPSULE!</p>}

        {stage === "idle" && (
          <GlowButton size="lg" full className="mt-4" disabled={!canPull} onClick={crank}>
            {coins >= PULL_COST ? `▶ CRANK IT (${PULL_COST} 🪙)` : `NEED ${PULL_COST - coins} MORE 🪙 — GO PLAY!`}
          </GlowButton>
        )}
        {stage === "cranking" && <p className="display mt-4 text-[11px] text-ink-dim">⚙ CRANKING…</p>}

        {/* reveal */}
        <AnimatePresence>
          {stage === "reveal" && won && (
            <motion.div
              initial={{ opacity: 0, scale: 0.7 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 300, damping: 18 }}
              className="mt-4"
            >
              <div className="relative mx-auto w-fit">
                <PixelBurst className="left-1/2 top-1/2" size={9} />
                <div
                  className={clsx("mx-auto flex h-28 w-28 items-center justify-center text-6xl", won.rarity === "legendary" && "fever-glow")}
                  style={{ background: RARITY[won.rarity].color, border: "3px solid var(--outline)", boxShadow: "0 5px 0 0 var(--outline)" }}
                >
                  {won.emoji}
                </div>
                {wonCount > 1 && (
                  <span
                    className="display absolute -right-3 -top-3 rounded-full bg-void px-2.5 py-1 text-[11px] text-brand-b"
                    style={{ border: "2px solid var(--outline)", boxShadow: "0 3px 0 var(--outline)" }}
                    aria-label={`${wonCount} copies collected`}
                  >
                    {wonCount}×
                  </span>
                )}
              </div>
              <p className={clsx("display mt-3 text-[11px]", won.rarity === "legendary" ? "hype-text" : won.rarity === "epic" ? "pop-text" : "")}>
                {RARITY[won.rarity].label}
              </p>
              <p className="display mt-1 text-sm">{won.name}</p>
              <p className="mt-1 text-xs text-ink-dim">
                {wasDup ? `Duplicate! Converted to +${RARITY[won.rarity].dupXp} XP ✨` : "NEW sticker — added to the album!"}
              </p>
              <div className="mt-4 flex gap-2">
                <GlowButton full variant="glass" onClick={done}>
                  Album
                </GlowButton>
                <GlowButton full disabled={coins < PULL_COST} onClick={() => (done(), crank())}>
                  Again ({PULL_COST} 🪙)
                </GlowButton>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </GlassCard>

      {/* the album */}
      <GlassCard className="mt-4 p-5">
        <div className="flex items-baseline justify-between">
          <p className="display text-xs leading-relaxed">📖 Sticker album</p>
          <p className="display text-[10px] text-brand-b">
            {album.owned}/{album.total}
          </p>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {STICKERS.map((s) => {
            const count = stickers[s.id] ?? 0;
            const owned = count > 0;
            return (
              <div
                key={s.id}
                title={owned ? `${s.name} · ${RARITY[s.rarity].label} · ${count} ${count === 1 ? "copy" : "copies"}` : "???"}
                aria-label={owned ? `${s.name}, ${count} ${count === 1 ? "copy" : "copies"}` : "Uncollected sticker"}
                className={clsx("relative flex aspect-square flex-col items-center justify-center", s.rarity === "legendary" && owned && "fever-glow")}
                style={{
                  background: owned ? RARITY[s.rarity].color : "var(--void-3)",
                  border: "3px solid var(--outline)",
                  opacity: owned ? 1 : 0.55,
                }}
              >
                <span className="text-2xl">{owned ? s.emoji : "❓"}</span>
                {count > 1 && (
                  <span
                    className="display absolute -right-1.5 -top-1.5 rounded-full bg-void px-1.5 py-1 text-[8px] leading-none text-brand-b"
                    style={{ border: "2px solid var(--outline)" }}
                    aria-hidden
                  >
                    {count}×
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-ink-faint">
          Commons are everywhere, legendaries are a 3% miracle. Duplicates melt into XP — nothing is wasted.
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
