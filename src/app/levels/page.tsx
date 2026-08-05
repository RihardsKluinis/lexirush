"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Mascot } from "@/components/Mascot";
import { useRequireOnboarding } from "@/lib/hooks";
import { learnedCount, useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import {
  FIRST_WORD_GATE,
  LEVELS_PER_WORD,
  WORLD_SIZE,
  challengeHref,
  levelSpec,
  mapSummary,
  nodeState,
  worldMeta,
} from "@/lib/levels";
import { gameMeta } from "@/lib/arcade";
import { LANGUAGE_META, Language, LevelProgress } from "@/lib/types";
import { clsx } from "@/lib/clsx";

/**
 * The Word Road — the level map. Every collected word opens 5 nodes;
 * every node is one arcade cabinet with a finite star challenge. Runs
 * in parallel with free play: same games, extra purpose.
 */

export default function LevelMap() {
  const ready = useRequireOnboarding();
  const profile = useLexi((s) => s.profile);
  const progress = useLexi((s) => s.progress);
  const levels = useLexi((s) => s.levels);

  if (!ready) return null;

  const lang = profile.lastActiveLang;
  const meta = LANGUAGE_META[lang];
  const langLevels = levels[lang];
  const collected = learnedCount(progress, lang);
  const vocabTotal = entriesForLang(lang).length;
  const summary = mapSummary(langLevels, collected, vocabTotal);

  // the map opens at FIRST_WORD_GATE collected words
  if (collected < FIRST_WORD_GATE) {
    return (
      <AppShell accentClass={meta.accentClass}>
        <PageHeader title="The word road" subtitle={`${meta.name} — level map`} backHref="/home" />
        <GlassCard block="pink" className="p-6 text-center">
          <Mascot size={72} className="mx-auto" />
          <p className="display mt-4 text-sm leading-relaxed">THE ROAD OPENS AT {FIRST_WORD_GATE} WORDS</p>
          <p className="mt-2 text-sm text-ink-dim">
            You have {collected} {meta.name} {collected === 1 ? "word" : "words"} so far. Every word you collect lays{" "}
            {LEVELS_PER_WORD} new levels of road — little versions of every arcade game, each with stars to win.
          </p>
          <Link href={`/learn/${lang}`} className="mt-5 inline-block">
            <GlowButton size="lg">▶ COLLECT YOUR FIRST WORDS</GlowButton>
          </Link>
        </GlassCard>
      </AppShell>
    );
  }

  const frontierWorld = Math.floor(summary.next / WORLD_SIZE);
  const worlds = Array.from({ length: frontierWorld + 1 }, (_, w) => w);
  const nextSpec = levelSpec(lang, summary.next);
  const nextGame = gameMeta(nextSpec.game);
  const nextPlayable = summary.nextState === "open";

  return (
    <AppShell accentClass={meta.accentClass}>
      <PageHeader
        title="The word road"
        subtitle={`${meta.name} — ${summary.cleared} cleared · ⭐ ${summary.stars}`}
        backHref="/home"
      />

      {/* next up */}
      <GlassCard bright glow className="mb-4 p-5">
        <div className="flex items-center gap-4">
          <span className="text-4xl" aria-hidden>
            {nextPlayable ? nextGame.emoji : "🔑"}
          </span>
          <div className="min-w-0 flex-1">
            <p className="display text-[9px] uppercase text-ink-dim">Next up · level {summary.next + 1}</p>
            {nextPlayable ? (
              <>
                <p className="display mt-0.5 text-sm leading-relaxed">{nextGame.title.toUpperCase()}</p>
                <p className="mt-0.5 text-xs text-ink-dim">
                  ⭐ at {nextSpec.target} pts · ⭐⭐⭐ at {nextSpec.star3} ends the run
                </p>
              </>
            ) : (
              <>
                <p className="display mt-0.5 text-sm leading-relaxed">
                  {summary.wordsNeeded === 1 ? "ONE WORD" : `${summary.wordsNeeded} WORDS`} FROM NEW ROAD
                </p>
                <p className="mt-0.5 text-xs text-ink-dim">
                  Each word lays {LEVELS_PER_WORD} more levels — {nextGame.title} is waiting at level {summary.next + 1}.
                </p>
              </>
            )}
          </div>
        </div>
        <Link href={nextPlayable ? challengeHref(lang, summary.next) : `/learn/${lang}`} className="mt-4 block">
          <GlowButton size="lg" full>
            {nextPlayable ? `▶ PLAY LEVEL ${summary.next + 1}` : "🔑 GO COLLECT WORDS"}
          </GlowButton>
        </Link>
      </GlassCard>

      {/* the worlds, newest first so the action is on top */}
      <div className="flex flex-col gap-4">
        {[...worlds].reverse().map((w) => (
          <World
            key={w}
            world={w}
            lang={lang}
            langLevels={langLevels}
            collected={collected}
            isFrontier={w === frontierWorld}
          />
        ))}
      </div>

      {/* teaser for the next world */}
      <GlassCard className="mt-4 p-4 text-center opacity-70">
        <p className="display text-[10px] text-ink-dim">
          🔒 {worldMeta(frontierWorld + 1).name.toUpperCase()} — {WORLD_SIZE * (frontierWorld + 1) - summary.next} levels
          of road away
        </p>
      </GlassCard>

      <p className="mt-5 px-1 text-xs text-ink-faint">
        The road and the free-play arcade share the same cabinets — the road just adds stars, targets and a finish
        line. Replay any cleared level to upgrade its stars.
      </p>
    </AppShell>
  );
}

function World({
  world,
  lang,
  langLevels,
  collected,
  isFrontier,
}: {
  world: number;
  lang: Language;
  langLevels: Record<number, LevelProgress> | undefined;
  collected: number;
  isFrontier: boolean;
}) {
  const meta = worldMeta(world);
  const start = world * WORLD_SIZE;
  const nodes = Array.from({ length: WORLD_SIZE }, (_, i) => start + i);
  // snake layout: 5 per row, odd rows flow right-to-left
  const rows: number[][] = [];
  for (let i = 0; i < nodes.length; i += 5) rows.push(nodes.slice(i, i + 5));

  return (
    <GlassCard block={meta.block} className={clsx("p-4", !isFrontier && "opacity-95")}>
      <div className="flex items-baseline justify-between px-1">
        <p className="display text-[10px] leading-relaxed">
          {meta.name.toUpperCase()}
        </p>
        <p className="display text-[8px] text-ink-dim">
          LV {start + 1}–{start + WORLD_SIZE}
        </p>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {rows.map((row, r) => (
          <div key={r} className="grid grid-cols-5 gap-2" style={r % 2 === 1 ? { direction: "rtl" } : undefined}>
            {row.map((index) => (
              <MapNode key={index} lang={lang} index={index} langLevels={langLevels} collected={collected} />
            ))}
          </div>
        ))}
      </div>
    </GlassCard>
  );
}

function MapNode({
  lang,
  index,
  langLevels,
  collected,
}: {
  lang: Language;
  index: number;
  langLevels: Record<number, LevelProgress> | undefined;
  collected: number;
}) {
  const state = nodeState(index, langLevels, collected);
  const spec = levelSpec(lang, index);
  const g = gameMeta(spec.game);
  const stars = langLevels?.[index]?.stars ?? 0;

  const inner = (
    <div
      className={clsx(
        "relative flex aspect-square flex-col items-center justify-center rounded-2xl border-[2px] border-glass-border",
        state === "done" && "bg-glass",
        state === "open" && "glass-bright edge-glow",
        state === "word-locked" && "bg-glass",
        state === "locked" && "bg-void-3 opacity-45"
      )}
      style={{ direction: "ltr" }}
      title={
        state === "locked"
          ? `Level ${index + 1} — locked`
          : `Level ${index + 1} · ${g.title} · ⭐ at ${spec.target}`
      }
    >
      {state === "open" && (
        <motion.span
          className="absolute -top-1.5 -right-1.5 text-xs"
          animate={{ scale: [1, 1.25, 1] }}
          transition={{ repeat: Infinity, duration: 1.4 }}
          aria-hidden
        >
          ▶
        </motion.span>
      )}
      <span className={clsx("text-xl leading-none", state === "locked" && "grayscale")} aria-hidden>
        {state === "word-locked" ? "🔑" : g.emoji}
      </span>
      <span className="display mt-1 text-[7px] leading-none text-ink-dim">{index + 1}</span>
      <span className="mt-0.5 text-[7px] leading-none" aria-label={`${stars} stars`}>
        {state === "done" ? "⭐".repeat(stars) : state === "locked" ? "" : "· · ·".slice(0, 5)}
      </span>
    </div>
  );

  if (state === "done" || state === "open") {
    return (
      <Link href={challengeHref(lang, index)} className="pressable block" aria-label={`Level ${index + 1}: ${g.title}`}>
        {inner}
      </Link>
    );
  }
  if (state === "word-locked") {
    return (
      <Link href={`/learn/${lang}`} className="pressable block" aria-label={`Level ${index + 1} — collect more words to open`}>
        {inner}
      </Link>
    );
  }
  return <div aria-label={`Level ${index + 1} locked`}>{inner}</div>;
}
