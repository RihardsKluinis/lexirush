"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { GlassCard } from "@/components/ui/GlassCard";
import { Mascot } from "@/components/Mascot";
import { IntroCinematic } from "@/components/IntroCinematic";
import { useLexi } from "@/lib/store";
import { logEvent } from "@/lib/analytics";
import { clsx } from "@/lib/clsx";

const rise = {
  initial: { opacity: 0, y: 22 },
  animate: { opacity: 1, y: 0 },
};

/** sample "pieces" for the hero product grid */
const HERO_WORDS = [
  { word: "bonjour", block: "block-yellow", lang: "" },
  { word: "水", block: "block-blue", lang: "font-ja" },
  { word: "你好", block: "block-pink", lang: "font-zh" },
  { word: "ami", block: "block-lilac", lang: "" },
  { word: "食べる", block: "block-pink", lang: "font-ja" },
  { word: "café", block: "block-blue", lang: "" },
  { word: "谢谢", block: "block-yellow", lang: "font-zh" },
  { word: "夢", block: "block-lilac", lang: "font-ja" },
];

const STARTERS = [
  { word: "l'eau", meaning: "water", tag: "French", block: "block-blue", font: "" },
  { word: "ありがとう", meaning: "thank you", tag: "Japanese", block: "block-pink", font: "font-ja" },
  { word: "朋友", meaning: "friend", tag: "Mandarin", block: "block-yellow", font: "font-zh" },
  { word: "manger", meaning: "to eat", tag: "French", block: "block-lilac", font: "" },
];

export default function Landing() {
  const onboarded = useLexi((s) => s.profile.onboarded);
  const hydrated = useLexi((s) => s.hydrated);
  const [tour, setTour] = useState(false);
  // try-first: START goes straight to onboarding — a guest account is
  // minted invisibly; sign-in stays available for returning collectors
  const cta = hydrated && onboarded ? "/home" : "/onboarding";
  const accountHref = hydrated && onboarded ? "/home" : "/login";

  useEffect(() => {
    logEvent("visit_landing");
  }, []);

  if (tour) {
    return <IntroCinematic onDone={() => setTour(false)} />;
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-5 pt-[calc(20px+env(safe-area-inset-top))] pb-14">
      {/* top bar */}
      <motion.div {...rise} transition={{ duration: 0.4 }} className="flex items-center justify-between">
        <span className="display text-sm text-brand-a">LEXIRUSH</span>
        <Link
          href={accountHref}
          className="pressable rounded-full border-[1.5px] border-glass-border bg-glass px-5 py-2 text-sm font-bold text-brand-a hover:bg-[var(--block-pink)]"
        >
          {onboarded ? "Open app" : "Sign in"}
        </Link>
      </motion.div>

      {/* hero: pink manifesto card + product grid card */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <motion.div {...rise} transition={{ duration: 0.5, delay: 0.05 }}>
          <GlassCard block="pink" className="flex h-full flex-col p-8">
            <div className="flex items-start justify-between gap-3">
              <h1 className="display text-3xl leading-snug sm:text-4xl" style={{ color: "#8a1b5e" }}>
                LEXI
                <br />
                RUSH
              </h1>
              <Mascot size={72} />
            </div>
            <p className="mt-6 max-w-xs text-lg leading-snug text-ink-dim">
              Collect the French, Japanese and Mandarin words you&apos;ll actually use — one by one, at your own pace,
              with little games to keep them yours.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={cta}
                className="pressable display inline-flex items-center gap-2 px-7 py-3.5 text-[11px]"
                style={{
                  background: "var(--block-yellow)",
                  border: "3px solid var(--outline)",
                  boxShadow: "0 5px 0 0 var(--outline), inset 2px 2px 0 rgba(255,255,255,0.35)",
                  color: "#1a0b24",
                }}
              >
                {onboarded ? "▶ CONTINUE" : "▶ START COLLECTING"}
              </Link>
              <button
                onClick={() => setTour(true)}
                className="pressable display inline-flex items-center gap-2 rounded-full border-[1.5px] border-glass-border bg-glass px-6 py-3.5 text-[10px] text-brand-a hover:bg-[var(--block-pink)]"
              >
                🎬 THE 30-SEC TOUR
              </button>
            </div>
            <p className="mt-3 text-xs text-ink-faint">No account needed — jump in, save later.</p>
          </GlassCard>
        </motion.div>

        <motion.div {...rise} transition={{ duration: 0.5, delay: 0.15 }}>
          <GlassCard className="h-full p-4">
            <div className="grid h-full grid-cols-4 gap-3">
              {HERO_WORDS.map((w, i) => (
                <motion.div
                  key={w.word}
                  initial={{ opacity: 0, scale: 0.7 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.25 + i * 0.06, type: "spring", stiffness: 260, damping: 18 }}
                  className={clsx(
                    "flex aspect-square items-center justify-center rounded-2xl border-[1.5px] border-glass-border p-1",
                    w.block
                  )}
                >
                  <span className={clsx("text-center text-base font-bold leading-tight break-all", w.lang)}>
                    {w.word}
                  </span>
                </motion.div>
              ))}
            </div>
          </GlassCard>
        </motion.div>
      </div>

      {/* starter words strip */}
      <motion.section {...rise} transition={{ duration: 0.5, delay: 0.3 }} className="mt-10">
        <h2 className="display mb-4 text-lg text-brand-a">FIRST ON THE SHELF</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {STARTERS.map((s) => (
            <GlassCard key={s.word} className="overflow-hidden">
              <div className={clsx("flex h-24 items-center justify-center border-b-[1.5px] border-glass-border", s.block)}>
                <span className={clsx("px-2 text-center text-2xl font-bold", s.font)}>{s.word}</span>
              </div>
              <div className="p-3">
                <p className="text-sm font-bold text-brand-a">{s.meaning}</p>
                <p className="text-[11px] text-ink-faint">{s.tag} · № curated</p>
              </div>
            </GlassCard>
          ))}
        </div>
      </motion.section>

      {/* the pitch, Rayo-style split */}
      <motion.section {...rise} transition={{ duration: 0.5, delay: 0.4 }} className="mt-10">
        <GlassCard className="grid grid-cols-1 gap-6 p-8 md:grid-cols-2">
          <div className={clsx("order-2 flex items-center justify-center rounded-3xl border-[1.5px] border-glass-border p-8 md:order-1", "block-coral")}>
            <span className="font-ja text-5xl font-bold" style={{ color: "#1a0b24" }}>
              記憶
            </span>
          </div>
          <div className="order-1 md:order-2">
            <h2 className="display text-lg text-brand-a">MAKING IT STICK</h2>
            <p className="mt-4 text-lg leading-snug text-ink-dim">
              Every word you collect comes with a real sentence, native-style audio, and a doodle pad for your own
              memory hint. A quiet scheduler brings each piece back right before you&apos;d forget it — and the
              playroom games only ever quiz the words on <em>your</em> shelf.
            </p>
            <ul className="mt-5 space-y-2 text-sm font-semibold text-ink">
              <li>→ Already know a word? Straight to the inventory.</li>
              <li>→ Stop whenever — no guilt mechanics.</li>
              <li>→ Two arcade games, unlocked from your second word.</li>
            </ul>
          </div>
        </GlassCard>
      </motion.section>

      <footer className="mt-10 flex items-center justify-center gap-6 text-xs text-ink-faint">
        <Link href="/attribution" className="hover:text-brand-a">
          Data & attribution
        </Link>
        <span aria-hidden>·</span>
        <span>Built with curated open dictionaries</span>
      </footer>
    </main>
  );
}
