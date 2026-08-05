"use client";

import { useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { useLexi } from "@/lib/store";
import { GameId, gameMeta } from "@/lib/arcade";
import {
  LevelSpec,
  challengeHref,
  levelGame,
  levelSpec,
  nodeState,
  starReward,
  starsFor,
  wordGate,
  worldMeta,
} from "@/lib/levels";
import { logEvent } from "@/lib/analytics";
import { entriesForLang } from "@/data/vocab";
import { Language } from "@/lib/types";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * The level-map ↔ arcade bridge.
 *
 * A game page opened as `/games/<id>?level=<n>` runs as a finite map
 * challenge: same game, but with a 1★/2★/3★ score target — and the run
 * ends victorious the instant the 3★ score is hit, so a level never
 * drags on. Free play (no query param) is completely untouched.
 *
 * NOTE: pages using this hook must render inside <Suspense>
 * (useSearchParams rule) — see ChallengePage below.
 */

export interface ChallengeFinish {
  stars: 0 | 1 | 2 | 3;
  /** stars improved over the previous best */
  improved: boolean;
  /** coins/xp paid out for the improvement (null when none) */
  reward: { coins: number; xp: number } | null;
}

export interface Challenge {
  /** true when this run is a map level */
  active: boolean;
  spec: LevelSpec | null;
  lang: Language;
  /** the very first level, reached from onboarding */
  isFirstWin: boolean;
  /** end the run in triumph the moment this returns true (3★ reached) */
  shouldEnd: (score: number) => boolean;
  /** call exactly once when the run ends; banks the result and pays rewards */
  finish: (score: number) => ChallengeFinish;
}

export function useLevelChallenge(game: GameId): Challenge {
  const searchParams = useSearchParams();
  const router = useRouter();
  const lang = useLexi((s) => s.profile.lastActiveLang);
  const recordLevelRun = useLexi((s) => s.recordLevelRun);
  const finished = useRef(false);

  const raw = searchParams.get("level");
  const isFirstWin = searchParams.get("first") === "1";
  const index = raw !== null && /^\d+$/.test(raw) ? parseInt(raw, 10) : null;
  // the node must actually belong to this cabinet, or it's not our level
  const valid = index !== null && levelGame(lang, index) === game;
  const spec = useMemo(() => (valid && index !== null ? levelSpec(lang, index) : null), [valid, index, lang]);

  const shouldEnd = useCallback((score: number) => !!spec && score >= spec.star3, [spec]);

  const finish = useCallback(
    (score: number): ChallengeFinish => {
      if (!spec) return { stars: 0, improved: false, reward: null };
      const state = useLexi.getState();
      const prevStars = state.levels[lang]?.[spec.index]?.stars ?? 0;
      const prevAttempts = state.levels[lang]?.[spec.index]?.attempts ?? 0;
      recordLevelRun(lang, spec.index, score);
      const stars = starsFor(spec, score);
      const improved = stars > prevStars;
      const per = starReward(spec.tier);
      const delta = improved ? stars - prevStars : 0;
      logEvent("level_run", {
        lang,
        data: { index: spec.index, game: spec.game, score, stars },
      });
      if (stars === 0 && prevAttempts + 1 >= 3) {
        logEvent("level_stuck", { lang, data: { index: spec.index, game: spec.game, attempts: prevAttempts + 1 } });
      }
      if (isFirstWin && stars > 0) logEvent("first_level_won", { lang });
      finished.current = true;
      return { stars, improved, reward: delta > 0 ? { coins: per.coins * delta, xp: per.xp * delta } : null };
    },
    [spec, lang, recordLevelRun, isFirstWin]
  );

  // replaying the same node resets the guard when the page re-mounts;
  // router is exposed via closure for retry navigation in the result panel
  void router;
  void finished;

  return { active: !!spec, spec, lang, isFirstWin, shouldEnd, finish };
}

/* ── UI pieces ──────────────────────────────────────────────── */

function Star({ lit, delay = 0, size = "text-4xl" }: { lit: boolean; delay?: number; size?: string }) {
  return (
    <motion.span
      initial={{ scale: 0, rotate: -30 }}
      animate={{ scale: 1, rotate: 0 }}
      transition={{ delay, type: "spring", stiffness: 320, damping: 14 }}
      className={clsx(size, !lit && "opacity-30 grayscale")}
      aria-hidden
    >
      ⭐
    </motion.span>
  );
}

/** compact strip for menu screens — what this level asks for */
export function ChallengeBanner({ spec }: { spec: LevelSpec }) {
  const world = worldMeta(spec.tier);
  return (
    <GlassCard block={world.block} className="mb-4 w-full max-w-xs p-4 text-left">
      <div className="flex items-baseline justify-between">
        <p className="display text-[10px] leading-relaxed">📍 LEVEL {spec.index + 1}</p>
        <p className="display text-[8px] text-ink-dim">{world.name.toUpperCase()}</p>
      </div>
      <p className="mt-2 text-sm text-ink-dim">
        <span className="font-bold">⭐ {spec.target}</span> · <span className="font-bold">⭐⭐ {spec.star2}</span> ·{" "}
        <span className="font-bold">⭐⭐⭐ {spec.star3}</span> pts
      </p>
      <p className="mt-1 text-[11px] text-ink-faint">Hit ⭐⭐⭐ and the run ends on the spot — short and sweet.</p>
    </GlassCard>
  );
}

/** tiny in-run chip: progress toward the next star */
export function ChallengeChip({ spec, score }: { spec: LevelSpec; score: number }) {
  const next = score >= spec.star3 ? null : score >= spec.star2 ? spec.star3 : score >= spec.target ? spec.star2 : spec.target;
  const stars = starsFor(spec, score);
  return (
    <div className="display glass mx-auto mt-2 w-fit px-3 py-1.5 text-[9px]" aria-live="polite">
      LV {spec.index + 1} · {"⭐".repeat(stars) || "—"}
      {next !== null && <span className="text-ink-faint"> · NEXT ⭐ AT {next}</span>}
    </div>
  );
}

/** full over-screen result: stars, rewards, and where to go next */
export function ChallengeResult({
  spec,
  lang,
  score,
  result,
  isFirstWin,
  onRetry,
}: {
  spec: LevelSpec;
  lang: Language;
  score: number;
  result: ChallengeFinish;
  isFirstWin: boolean;
  onRetry: () => void;
}) {
  const levels = useLexi((s) => s.levels);
  const progress = useLexi((s) => s.progress);
  const collected = Object.values(progress).filter((p) => p.lang === lang).length;
  const vocabTotal = entriesForLang(lang).length;

  const cleared = result.stars > 0;
  const nextIndex = spec.index + 1;
  const nextExists = nextIndex < (vocabTotal >= 3 ? (vocabTotal - 3 + 1) * 5 : 0);
  const nextSt = nextExists ? nodeState(nextIndex, levels[lang], collected) : "locked";
  const nextGame = nextExists ? gameMeta(levelGame(lang, nextIndex)) : null;
  const needWords = nextExists ? Math.max(0, wordGate(nextIndex) - collected) : 0;

  return (
    <GlassCard bright className="w-full max-w-xs p-5 text-center">
      <p className="display text-[10px] text-ink-dim">LEVEL {spec.index + 1}</p>
      <div className="mt-2 flex items-center justify-center gap-2">
        <Star lit={result.stars >= 1} delay={0.1} />
        <Star lit={result.stars >= 2} delay={0.28} size="text-5xl" />
        <Star lit={result.stars >= 3} delay={0.46} />
      </div>
      <p className={clsx("display mt-3 text-sm", cleared ? "pop-text" : "text-ink-dim")}>
        {result.stars === 3 ? "FLAWLESS!" : result.stars === 2 ? "CLEARED IN STYLE!" : result.stars === 1 ? "CLEARED!" : "SO CLOSE!"}
      </p>
      <p className="mt-2 text-sm text-ink-dim">
        <span className="display text-brand-b">{score}</span> / {spec.target} pts
        {!cleared && <span> — the level wants {spec.target - score} more</span>}
      </p>
      {result.reward && (
        <p className="mt-2 text-xs font-bold text-ink">
          +{result.reward.coins} 🪙 · +{result.reward.xp} XP
        </p>
      )}

      <div className="mt-5 flex flex-col gap-2.5">
        {isFirstWin && cleared ? (
          <Link href="/home" className="block">
            <GlowButton size="lg" full className="animate-pulse">
              🎉 FIRST LEVEL DOWN — ENTER THE SHOP
            </GlowButton>
          </Link>
        ) : (
          <>
            {cleared && nextExists && nextSt !== "locked" && nextGame && (
              needWords > 0 ? (
                <Link href={`/learn/${lang}`} className="block">
                  <GlowButton size="lg" full>
                    🔑 {needWords === 1 ? "1 WORD" : `${needWords} WORDS`} TO OPEN LEVEL {nextIndex + 1}
                  </GlowButton>
                </Link>
              ) : (
                <Link href={challengeHref(lang, nextIndex)} className="block">
                  <GlowButton size="lg" full>
                    ▶ LEVEL {nextIndex + 1}: {nextGame.emoji} {nextGame.title.toUpperCase()}
                  </GlowButton>
                </Link>
              )
            )}
            <GlowButton variant={cleared ? "glass" : "primary"} full onClick={() => { sfx.pop(); onRetry(); }}>
              ↻ {cleared ? "REPLAY FOR MORE STARS" : "TRY AGAIN"}
            </GlowButton>
            <Link href="/levels" className="block">
              <GlowButton variant="glass" full>
                🗺️ BACK TO THE MAP
              </GlowButton>
            </Link>
          </>
        )}
      </div>
    </GlassCard>
  );
}
