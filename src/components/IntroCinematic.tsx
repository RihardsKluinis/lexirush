"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot } from "@/components/Mascot";
import { logEvent } from "@/lib/analytics";
import { clsx } from "@/lib/clsx";

/**
 * The ~30-second tour — everything LexiRush is, in six scenes.
 *
 * Pure code (Framer Motion), so it always matches the live app: no
 * video file, no loading, theme-perfect. Tap advances, SKIP is always
 * on screen, the last scene waits for the CTA. Respects
 * prefers-reduced-motion by swapping springs for gentle fades.
 */

const SCENE_MS = 4800;
const SCENES = 6;

const HERO_BLOCKS = [
  { word: "bonjour", block: "var(--block-yellow)", font: "" },
  { word: "水", block: "var(--block-blue)", font: "font-ja" },
  { word: "你好", block: "var(--block-pink)", font: "font-zh" },
  { word: "ami", block: "var(--block-lilac)", font: "" },
  { word: "食べる", block: "var(--block-pink)", font: "font-ja" },
  { word: "café", block: "var(--block-blue)", font: "" },
  { word: "谢谢", block: "var(--block-yellow)", font: "font-zh" },
  { word: "夢", block: "var(--block-lilac)", font: "font-ja" },
];

const ROAD_NODES = ["🗼", "⚡", "🧠", "🥷", "💥"];
const CABINETS = ["🗼", "⚔️", "⚡", "🔨", "☄️", "🧠", "🔤", "🥷", "🫧", "🪖", "💥"];
const FLAMES = ["🌱", "✨", "🕯️", "🔥", "🌟"];
const CAPSULE_STICKERS = ["🍙", "🕹️", "🐉", "🏆"];

export function IntroCinematic({ onDone }: { onDone: (skipped: boolean) => void }) {
  const [scene, setScene] = useState(0);
  const reduced = useReducedMotion();
  const doneRef = useRef(false);

  useEffect(() => {
    logEvent("intro_start");
  }, []);

  // auto-advance every scene except the last (which waits for the CTA)
  useEffect(() => {
    if (scene >= SCENES - 1) return;
    const t = setTimeout(() => setScene((s) => Math.min(SCENES - 1, s + 1)), SCENE_MS);
    return () => clearTimeout(t);
  }, [scene]);

  const finish = (skipped: boolean) => {
    if (doneRef.current) return;
    doneRef.current = true;
    logEvent(skipped ? "intro_skip" : "intro_finish");
    onDone(skipped);
  };

  const spring = useMemo(
    () => (reduced ? { duration: 0.3 } : { type: "spring" as const, stiffness: 280, damping: 20 }),
    [reduced]
  );

  return (
    <div
      className="fixed inset-0 z-[100] flex flex-col"
      style={{ background: "var(--void)" }}
      onClick={() => scene < SCENES - 1 && setScene((s) => s + 1)}
      role="dialog"
      aria-label="LexiRush in 30 seconds"
    >
      {/* top bar: brand + skip */}
      <div className="flex items-center justify-between px-6 pt-[calc(18px+env(safe-area-inset-top))]">
        <span className="display text-xs text-brand-a">LEXIRUSH</span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            finish(true);
          }}
          className="pressable display rounded-full border-[1.5px] border-glass-border bg-glass px-4 py-2 text-[9px] text-ink-dim"
        >
          SKIP ✕
        </button>
      </div>

      {/* the stage */}
      <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
        <AnimatePresence mode="wait">
          <motion.div
            key={scene}
            initial={{ opacity: 0, y: reduced ? 0 : 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduced ? 0 : -18 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-sm"
          >
            {scene === 0 && (
              <div>
                <div className="mx-auto grid w-64 grid-cols-4 gap-2">
                  {HERO_BLOCKS.map((b, i) => (
                    <motion.div
                      key={b.word}
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: -40, rotate: -8 }}
                      animate={{ opacity: 1, y: 0, rotate: 0 }}
                      transition={{ delay: 0.15 + i * 0.12, ...spring }}
                      className="flex aspect-square items-center justify-center rounded-xl border-[2px] border-glass-border"
                      style={{ background: b.block }}
                    >
                      <span className={clsx("text-xs font-bold", b.font)}>{b.word}</span>
                    </motion.div>
                  ))}
                </div>
                <h1 className="display mt-6 text-xl leading-relaxed text-brand-a">
                  COLLECT THE WORDS
                  <br />
                  YOU&apos;LL ACTUALLY USE
                </h1>
                <p className="mt-3 text-sm text-ink-dim">French · Japanese · Mandarin</p>
              </div>
            )}

            {scene === 1 && (
              <div>
                <motion.div
                  initial={reduced ? { opacity: 0 } : { rotateY: 90, opacity: 0 }}
                  animate={{ rotateY: 0, opacity: 1 }}
                  transition={{ delay: 0.15, ...spring }}
                  className="mx-auto w-56 rounded-3xl border-[2.5px] border-glass-border bg-glass p-6"
                >
                  <p className="display text-2xl text-brand-a">bonjour</p>
                  <p className="mt-1 text-sm text-ink-dim">/bɔ̃.ʒuʁ/ · hello</p>
                  <p className="mt-3 text-xs text-ink-faint">« Bonjour, un café s&apos;il vous plaît. »</p>
                  <motion.div
                    animate={reduced ? {} : { scale: [1, 1.06, 1] }}
                    transition={{ repeat: Infinity, duration: 1.4, delay: 0.8 }}
                    className="card-accent display mx-auto mt-4 w-fit rounded-full px-4 py-2 text-[9px]"
                  >
                    + ADD TO SHELF
                  </motion.div>
                </motion.div>
                <h2 className="display mt-6 text-sm leading-relaxed text-brand-a">
                  ONE BY ONE, AT YOUR PACE
                </h2>
                <p className="mt-2 text-sm text-ink-dim">Real sentences, native audio, your own doodle hints.</p>
              </div>
            )}

            {scene === 2 && (
              <div>
                <div className="mx-auto flex w-fit items-center gap-2">
                  {ROAD_NODES.map((emoji, i) => (
                    <div key={i} className="flex items-center">
                      <motion.div
                        initial={reduced ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ delay: 0.2 + i * 0.35, ...spring }}
                        className="flex h-12 w-12 flex-col items-center justify-center rounded-2xl border-[2px] border-glass-border bg-glass"
                      >
                        <span className="text-lg leading-none">{emoji}</span>
                        <span className="text-[7px] leading-none">⭐⭐⭐</span>
                      </motion.div>
                      {i < ROAD_NODES.length - 1 && (
                        <motion.span
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: 0.35 + i * 0.35 }}
                          className="mx-0.5 text-ink-faint"
                          aria-hidden
                        >
                          ─
                        </motion.span>
                      )}
                    </div>
                  ))}
                </div>
                <motion.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: 1.9 }}
                  className="display mt-4 text-[10px] text-brand-b"
                >
                  +1 WORD = 5 NEW LEVELS
                </motion.p>
                <h2 className="display mt-4 text-sm leading-relaxed text-brand-a">THE WORD ROAD</h2>
                <p className="mt-2 text-sm text-ink-dim">
                  Every word you collect opens five arcade levels — stars, targets, a road that grows with you.
                </p>
              </div>
            )}

            {scene === 3 && (
              <div>
                <div className="mx-auto grid w-64 grid-cols-4 gap-2">
                  {CABINETS.map((c, i) => (
                    <motion.div
                      key={i}
                      initial={reduced ? { opacity: 0 } : { scale: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ delay: 0.1 + i * 0.09, ...spring }}
                      className="flex aspect-square items-center justify-center rounded-xl border-[2px] border-glass-border bg-glass text-xl"
                    >
                      {c}
                    </motion.div>
                  ))}
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 1.2 }}
                    className="display flex aspect-square items-center justify-center rounded-xl border-[2px] border-dashed border-glass-border text-[8px] text-ink-faint"
                  >
                    FREE
                    <br />
                    PLAY
                  </motion.div>
                </div>
                <h2 className="display mt-6 text-sm leading-relaxed text-brand-a">11 ARCADE CABINETS</h2>
                <p className="mt-2 text-sm text-ink-dim">
                  Stackers, slashers, shooters — and they only ever quiz <em>your</em> words.
                </p>
              </div>
            )}

            {scene === 4 && (
              <div>
                <div className="relative mx-auto h-36 w-36">
                  <motion.span
                    className="absolute left-1/2 top-0 -translate-x-1/2 text-7xl"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    aria-hidden
                  >
                    🎰
                  </motion.span>
                  <motion.span
                    initial={reduced ? { opacity: 0 } : { y: -10, opacity: 0, scale: 0.5 }}
                    animate={{ y: 46, opacity: 1, scale: 1 }}
                    transition={{ delay: 0.5, ...spring }}
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 text-3xl"
                    aria-hidden
                  >
                    🔮
                  </motion.span>
                  {CAPSULE_STICKERS.map((s, i) => (
                    <motion.span
                      key={i}
                      initial={{ opacity: 0, x: 0, y: 60 }}
                      animate={reduced ? { opacity: 1 } : { opacity: 1, x: (i - 1.5) * 34, y: 96 }}
                      transition={{ delay: 1.1 + i * 0.15, ...spring }}
                      className="absolute left-1/2 top-0 -translate-x-1/2 text-2xl"
                      aria-hidden
                    >
                      {s}
                    </motion.span>
                  ))}
                </div>
                <h2 className="display mt-8 text-sm leading-relaxed text-brand-a">CRANK THE GACHA</h2>
                <p className="mt-2 text-sm text-ink-dim">
                  Learning pays coins; coins crank capsules. Fill an album, power on the next machine.
                </p>
              </div>
            )}

            {scene === 5 && (
              <div onClick={(e) => e.stopPropagation()}>
                <div className="flex items-end justify-center gap-3">
                  {FLAMES.map((f, i) => (
                    <motion.span
                      key={i}
                      initial={reduced ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ delay: 0.15 + i * 0.22, ...spring }}
                      style={{ fontSize: `${18 + i * 8}px` }}
                      aria-hidden
                    >
                      {f}
                    </motion.span>
                  ))}
                </div>
                <h2 className="display mt-5 text-sm leading-relaxed text-brand-a">SHOW UP, THE FLAME GROWS</h2>
                <p className="mt-2 text-sm text-ink-dim">
                  Streak chests pay coins. One quiet day a week? Covered by the umbrella ☂️ — no guilt in this shop.
                </p>
                <div className="mt-7 flex flex-col items-center gap-3">
                  <Mascot size={56} />
                  <GlowButton
                    size="lg"
                    onClick={(e) => {
                      e.stopPropagation();
                      finish(false);
                    }}
                  >
                    ▶ START COLLECTING
                  </GlowButton>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* progress dots */}
      <div
        className="flex items-center justify-center gap-1.5 pb-[calc(22px+env(safe-area-inset-bottom))]"
        aria-label={`Scene ${scene + 1} of ${SCENES}`}
      >
        {Array.from({ length: SCENES }, (_, i) => (
          <button
            key={i}
            onClick={(e) => {
              e.stopPropagation();
              setScene(i);
            }}
            aria-label={`Go to scene ${i + 1}`}
            className={clsx(
              "h-2 rounded-full border border-glass-border transition-all duration-300",
              i === scene ? "w-7 bg-brand-a" : "w-2 bg-glass"
            )}
          />
        ))}
      </div>
    </div>
  );
}
