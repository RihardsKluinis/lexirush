"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Mascot } from "@/components/Mascot";
import { PixelBurst } from "@/components/Juice";
import { useRequireOnboarding } from "@/lib/hooks";
import { useLexi } from "@/lib/store";
import {
  COLLECTIONS,
  MAX_COPIES,
  RARITY,
  Sticker,
  collectionById,
  collectionComplete,
  collectionMaxed,
  collectionProgress,
  isCollectionUnlocked,
  rollStickerIn,
} from "@/lib/gacha";
import { logEvent } from "@/lib/analytics";
import { hashSeed, mulberry32 } from "@/lib/random";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/** One capsule machine — crank coins into one collection's stickers. */

type Stage = "idle" | "cranking" | "capsule" | "reveal";

const CAPSULE_DOTS = Array.from({ length: 14 }, (_, i) => {
  const r = mulberry32(hashSeed(`capsule-${i}`));
  return { left: 12 + r() * 72, top: 12 + r() * 55, hue: ["#ff9ad5", "#ffd24a", "#7cb8ff", "#c39bff", "#7ce8c3"][i % 5] };
});

export default function GachaMachine() {
  const params = useParams<{ collection: string }>();
  const router = useRouter();
  const ready = useRequireOnboarding();
  const coins = useLexi((s) => s.coins);
  const stickers = useLexi((s) => s.stickers);
  const redeemPull = useLexi((s) => s.redeemPull);

  const [stage, setStage] = useState<Stage>("idle");
  const [won, setWon] = useState<Sticker | null>(null);
  const [wasDup, setWasDup] = useState(false);
  const [justCompleted, setJustCompleted] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const c = collectionById(params.collection);
  const unlocked = c ? isCollectionUnlocked(c.id, stickers) : false;

  useEffect(() => {
    if (ready && (!c || !unlocked)) router.replace("/games/gacha");
  }, [ready, c, unlocked, router]);

  if (!ready || !c || !unlocked) return null;

  const prog = collectionProgress(c, stickers);
  const complete = collectionComplete(c, stickers);
  const maxed = collectionMaxed(c, stickers);
  const nextIdx = COLLECTIONS.findIndex((x) => x.id === c.id) + 1;
  const nextMachine = COLLECTIONS[nextIdx];
  const canPull = coins >= c.cost && stage === "idle" && !maxed;
  const wonCount = won ? (stickers[won.id] ?? 0) : 0;

  const crank = () => {
    if (!canPull) return;
    const sticker = rollStickerIn(c, stickers);
    if (!sticker) return; // machine emptied between renders
    const owned = stickers[sticker.id] ?? 0;
    const completesAlbum =
      !complete && owned === 0 && c.stickers.every((s) => s.id === sticker.id || (stickers[s.id] ?? 0) > 0);
    setWon(sticker);
    setWasDup(owned > 0);
    setJustCompleted(completesAlbum);
    redeemPull(c.cost, sticker.id, RARITY[sticker.rarity].dupXp);
    logEvent("gacha_pull", { data: { collection: c.id, sticker: sticker.id, dup: owned > 0 } });
    if (completesAlbum) logEvent("collection_complete", { data: { collection: c.id } });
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
    if (justCompleted || won.rarity === "legendary") sfx.fanfare();
    else if (won.rarity === "epic") sfx.levelUp();
    else sfx.pop();
    setStage("reveal");
  };

  const done = () => {
    setStage("idle");
    setWon(null);
    setJustCompleted(false);
  };

  return (
    <AppShell accentClass="lang-ja">
      <PageHeader title={c.machine} subtitle={`${c.name} album — ${prog.owned}/${prog.total} stickers`} backHref="/games/gacha" />

      {/* wallet */}
      <GlassCard className="mb-4 flex items-center justify-between p-4">
        <p className="display text-xs">
          🪙 <span className="text-brand-b">{coins}</span> COINS
        </p>
        <p className="text-xs text-ink-faint">One crank costs {c.cost} 🪙 · dupes cap at {MAX_COPIES}×</p>
      </GlassCard>

      {/* album complete banner */}
      {complete && (
        <GlassCard block="yellow" glow className="mb-4 p-4 text-center">
          <p className="display text-xs leading-relaxed">🎉 {c.name.toUpperCase()} — ALBUM COMPLETE!</p>
          {nextMachine ? (
            <Link href={`/games/gacha/${nextMachine.id}`} className="mt-3 inline-block">
              <GlowButton size="sm">
                {nextMachine.emoji} {nextMachine.machine} IS POWERED ON →
              </GlowButton>
            </Link>
          ) : (
            <p className="mt-1 text-xs text-ink-dim">Every machine conquered. You are the gacha.</p>
          )}
          {!maxed && <p className="mt-2 text-[11px] text-ink-faint">Keep cranking for spare copies — dupes melt into XP.</p>}
        </GlassCard>
      )}

      {/* the machine */}
      <GlassCard block={c.block} className="relative overflow-hidden p-5 text-center">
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
            {CAPSULE_DOTS.map((d, i) => (
              <span
                key={i}
                className="absolute h-7 w-7 rounded-full"
                style={{
                  left: `${d.left}%`,
                  top: `${d.top}%`,
                  background: `linear-gradient(to bottom, ${d.hue} 50%, #fdf2ff 50%)`,
                  border: "2px solid var(--outline)",
                  opacity: maxed ? 0.25 : 1,
                }}
                aria-hidden
              />
            ))}
            <Mascot size={44} className="absolute bottom-1 left-1/2 -translate-x-1/2" bounce={stage === "idle" && !maxed} />
          </div>
          {/* machine body */}
          <div
            className="mx-auto flex h-24 w-52 flex-col items-center justify-center gap-1"
            style={{
              background: `var(--block-${c.block})`,
              border: "3px solid var(--outline)",
              boxShadow: "0 5px 0 0 var(--outline)",
            }}
          >
            <span className="display text-[10px]" style={{ color: "var(--ink-on-block)" }}>
              {c.machine}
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
            {maxed
              ? "SOLD OUT — EVERY STICKER AT 4×"
              : coins >= c.cost
                ? `▶ CRANK IT (${c.cost} 🪙)`
                : `NEED ${c.cost - coins} MORE 🪙 — GO PLAY!`}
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
                {justCompleted
                  ? `🎊 THE ${c.name.toUpperCase()} ALBUM IS COMPLETE!`
                  : wasDup
                    ? `Duplicate! Converted to +${RARITY[won.rarity].dupXp} XP ✨${wonCount >= MAX_COPIES ? ` · at ${MAX_COPIES}× it leaves the pool` : ""}`
                    : "NEW sticker — added to the album!"}
              </p>
              {justCompleted && nextMachine && (
                <Link href={`/games/gacha/${nextMachine.id}`} className="mt-3 inline-block">
                  <GlowButton size="sm" className="animate-pulse">
                    {nextMachine.emoji} {nextMachine.machine} POWERED ON →
                  </GlowButton>
                </Link>
              )}
              <div className="mt-4 flex gap-2">
                <GlowButton full variant="glass" onClick={done}>
                  Album
                </GlowButton>
                <GlowButton full disabled={coins < c.cost || maxed} onClick={() => (done(), crank())}>
                  Again ({c.cost} 🪙)
                </GlowButton>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </GlassCard>

      {/* the album */}
      <GlassCard className="mt-4 p-5">
        <div className="flex items-baseline justify-between">
          <p className="display text-xs leading-relaxed">📖 {c.name} album</p>
          <p className="display text-[10px] text-brand-b">
            {prog.owned}/{prog.total}
          </p>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
          {c.stickers.map((s) => {
            const count = stickers[s.id] ?? 0;
            const owned = count > 0;
            return (
              <div
                key={s.id}
                title={owned ? `${s.name} · ${RARITY[s.rarity].label} · ${count} ${count === 1 ? "copy" : "copies"}` : "???"}
                aria-label={owned ? `${s.name}, ${count} ${count === 1 ? "copy" : "copies"}` : "Uncollected sticker"}
                className={clsx(
                  "relative flex aspect-square flex-col items-center justify-center",
                  s.rarity === "legendary" && owned && "fever-glow"
                )}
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
                    {count === MAX_COPIES ? "MAX" : `${count}×`}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-ink-faint">
          Commons are everywhere, legendaries are a 3% miracle. Duplicates melt into XP, and at {MAX_COPIES}× a sticker
          stops dropping entirely — the machine rerolls it into something you still need.
        </p>
      </GlassCard>

      <Link href="/games/gacha" className="mt-4 block">
        <GlowButton variant="glass" full>
          ← THE GACHA CORNER
        </GlowButton>
      </Link>
    </AppShell>
  );
}
