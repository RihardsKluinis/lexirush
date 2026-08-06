"use client";

import Link from "next/link";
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
  LevelNodeState,
  LevelSpec,
  WORLD_SIZE,
  challengeHref,
  levelCount,
  levelSpec,
  mapSummary,
  nodeState,
  worldMeta,
} from "@/lib/levels";
import { gameMeta } from "@/lib/arcade";
import { LANGUAGE_META, Language, LevelProgress } from "@/lib/types";
import { hashSeed, mulberry32 } from "@/lib/random";
import { clsx } from "@/lib/clsx";

/**
 * The Word Road — every level is its own floating techno island.
 *
 * A dark sky panel, hex platforms with neon rims and circuit traces,
 * anti-grav glow underneath, energy beams zig-zagging island to island.
 * Later levels hover above; the frontier island pulses. Only a window
 * around the frontier is rendered so a 3000-node road stays feather-light.
 */

/* islands rendered around the frontier: N cleared below, M ahead above */
const BEHIND = 8;
const AHEAD = 4;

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
  const total = levelCount(vocabTotal);

  // the map opens at FIRST_WORD_GATE collected words
  if (collected < FIRST_WORD_GATE) {
    return (
      <AppShell accentClass={meta.accentClass}>
        <PageHeader title="The word road" subtitle={`${meta.name} — level map`} backHref="/home" />
        <GlassCard block="pink" className="p-6 text-center">
          <Mascot size={72} className="mx-auto" />
          <p className="display mt-4 text-sm leading-relaxed">THE ROAD OPENS AT {FIRST_WORD_GATE} WORDS</p>
          <p className="mt-2 text-sm text-ink-dim">
            You have {collected} {meta.name} {collected === 1 ? "word" : "words"} so far. Every word you collect raises{" "}
            {LEVELS_PER_WORD} new islands — little versions of every arcade game, each with stars to win.
          </p>
          <Link href={`/learn/${lang}`} className="mt-5 inline-block">
            <GlowButton size="lg">▶ COLLECT YOUR FIRST WORDS</GlowButton>
          </Link>
        </GlassCard>
      </AppShell>
    );
  }

  const nextSpec = levelSpec(lang, summary.next);
  const nextGame = gameMeta(nextSpec.game);
  const nextPlayable = summary.nextState === "open";

  // the render window, listed top-to-bottom = later → earlier (you climb up)
  const from = Math.max(0, summary.next - BEHIND);
  const to = Math.min(total - 1, summary.next + AHEAD);
  const indices: number[] = [];
  for (let i = to; i >= from; i--) indices.push(i);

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
            <p className="display text-[9px] uppercase text-ink-dim">Next island · level {summary.next + 1}</p>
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
                  {summary.wordsNeeded === 1 ? "ONE WORD" : `${summary.wordsNeeded} WORDS`} FROM NEW ISLANDS
                </p>
                <p className="mt-0.5 text-xs text-ink-dim">
                  Each word raises {LEVELS_PER_WORD} more — {nextGame.title} hovers at level {summary.next + 1}.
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

      {/* ── the sky: dark panel, stars, floating islands ── */}
      <div
        className="relative overflow-hidden rounded-[28px] px-3 py-6"
        style={{
          border: "3px solid var(--outline)",
          background: "linear-gradient(180deg, #1c1140 0%, #140b30 45%, #0c0722 100%)",
          boxShadow: "inset 0 0 60px rgba(120, 80, 255, 0.12)",
        }}
      >
        <StarField />

        {to < total - 1 && (
          <p className="display relative z-10 mb-4 text-center text-[9px] tracking-wider text-[rgba(210,190,255,0.55)]">
            ⋮ {total - 1 - to} MORE ISLANDS BEING CHARTED ABOVE ⋮
          </p>
        )}

        <div className="relative z-10">
          {indices.map((index, k) => {
            const spec = levelSpec(lang, index);
            const st = nodeState(index, langLevels, collected);
            const stars = langLevels?.[index]?.stars ?? 0;
            const below = indices[k + 1]; // the earlier island rendered beneath
            return (
              <div key={index}>
                <IslandRow lang={lang} spec={spec} state={st} stars={stars} collected={collected} />
                {/* a world's first island carries its gate sign at the boundary below it */}
                {index % WORLD_SIZE === 0 && index !== 0 && <WorldSign tier={Math.floor(index / WORLD_SIZE)} />}
                {below !== undefined && (
                  <Beam
                    fromX={isleX(lang, index)}
                    toX={isleX(lang, below)}
                    traveled={(langLevels?.[below]?.stars ?? 0) >= 1}
                  />
                )}
              </div>
            );
          })}
        </div>

        {from > 0 ? (
          <p className="display relative z-10 mt-4 text-center text-[9px] tracking-wider text-[rgba(210,190,255,0.55)]">
            🏁 {from} CONQUERED {from === 1 ? "ISLAND" : "ISLANDS"} IN THE CLOUDS BELOW — EVERY ⭐ KEPT
          </p>
        ) : (
          <p className="display relative z-10 mt-4 text-center text-[9px] tracking-wider text-[rgba(210,190,255,0.55)]">
            ⛅ THE ROAD BEGINS HERE
          </p>
        )}
      </div>

      <p className="mt-5 px-1 text-xs text-ink-faint">
        Same cabinets as the free-play arcade — the road just adds stars, targets and a finish line. Tap any conquered
        island to replay it for more stars.
      </p>
    </AppShell>
  );
}

/* ── layout: alternating drift with a seeded wobble ─────────── */

/** island center as % of the row width */
function isleX(lang: Language, index: number): number {
  const r = mulberry32(hashSeed(`isle-${lang}-${index}`));
  const base = index % 2 === 0 ? 27 : 73;
  return Math.max(20, Math.min(80, base + (r() - 0.5) * 14));
}

/* ── pieces ─────────────────────────────────────────────────── */

function StarField() {
  const dots = Array.from({ length: 34 }, (_, i) => {
    const r = mulberry32(hashSeed(`sky-${i}`));
    return {
      left: r() * 100,
      top: r() * 100,
      size: 1 + r() * 2.2,
      opacity: 0.25 + r() * 0.6,
      delay: r() * 4,
      tint: i % 5 === 0 ? "#ffd24a" : i % 3 === 0 ? "#9be8ff" : "#e8ddff",
    };
  });
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {dots.map((d, i) => (
        <span
          key={i}
          className="beacon-blink absolute rounded-full"
          style={{
            left: `${d.left}%`,
            top: `${d.top}%`,
            width: d.size,
            height: d.size,
            background: d.tint,
            opacity: d.opacity,
            animationDelay: `${d.delay}s`,
          }}
        />
      ))}
    </div>
  );
}

function WorldSign({ tier }: { tier: number }) {
  const w = worldMeta(tier);
  return (
    <div className="relative z-10 mb-2 flex justify-center">
      <span
        className="display rounded-full px-4 py-1.5 text-[9px] tracking-widest"
        style={{
          color: "#0c0722",
          background: `var(--block-${w.block})`,
          border: "2px solid var(--outline)",
          boxShadow: `0 0 18px color-mix(in oklab, var(--block-${w.block}) 60%, transparent), 0 3px 0 var(--outline)`,
        }}
      >
        ⬢ WORLD {tier + 1} · {w.name.toUpperCase()}
      </span>
    </div>
  );
}

/** the energy beam between two islands */
function Beam({ fromX, toX, traveled }: { fromX: number; toX: number; traveled: boolean }) {
  return (
    <svg viewBox="0 0 100 34" preserveAspectRatio="none" className="block h-9 w-full" aria-hidden>
      <path
        d={`M ${fromX} 0 C ${fromX} 18, ${toX} 16, ${toX} 34`}
        fill="none"
        stroke={traveled ? "var(--brand-b)" : "rgba(190,160,255,0.35)"}
        strokeWidth={traveled ? 1.6 : 1.2}
        strokeLinecap="round"
        strokeDasharray="3.5 3.5"
        className={traveled ? "beam-flow" : undefined}
        style={traveled ? { filter: "drop-shadow(0 0 3px var(--brand-b))" } : undefined}
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function IslandRow({
  lang,
  spec,
  state,
  stars,
  collected,
}: {
  lang: Language;
  spec: LevelSpec;
  state: LevelNodeState;
  stars: LevelProgress["stars"];
  collected: number;
}) {
  const x = isleX(lang, spec.index);
  const g = gameMeta(spec.game);
  const world = worldMeta(spec.tier);
  const accent = `var(--block-${world.block})`;
  const r = mulberry32(hashSeed(`decor-${lang}-${spec.index}`));
  const bobDelay = r() * 4;
  const needWords = Math.max(0, spec.wordGate - collected);

  const label =
    state === "done"
      ? `Level ${spec.index + 1}: ${g.title} — ${stars} star${stars === 1 ? "" : "s"}, tap to replay`
      : state === "open"
        ? `Level ${spec.index + 1}: ${g.title} — ready to play`
        : state === "word-locked"
          ? `Level ${spec.index + 1} — collect ${needWords} more word${needWords === 1 ? "" : "s"} to open`
          : `Level ${spec.index + 1} — locked`;

  const island = (
    <div
      className={clsx("isle-bob relative", state === "locked" && "opacity-40 grayscale")}
      style={{ width: 196, animationDelay: `${bobDelay}s` }}
    >
      <TechnoIslandArt accent={accent} seed={r} frontier={state === "open"} done={state === "done"} />

      {/* star arc */}
      <div className="absolute left-1/2 top-[-4px] flex -translate-x-1/2 items-end gap-0.5" aria-hidden>
        <span className={clsx("text-xs", stars >= 1 ? "" : "opacity-25 grayscale")} style={{ transform: "rotate(-14deg) translateY(3px)" }}>⭐</span>
        <span className={clsx("text-sm", stars >= 2 ? "" : "opacity-25 grayscale")}>⭐</span>
        <span className={clsx("text-xs", stars >= 3 ? "" : "opacity-25 grayscale")} style={{ transform: "rotate(14deg) translateY(3px)" }}>⭐</span>
      </div>

      {/* the badge */}
      <div
        className={clsx(
          "absolute left-1/2 top-[14px] flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full",
          state === "open" && "node-pulse"
        )}
        style={{
          background:
            state === "locked"
              ? "radial-gradient(circle at 35% 30%, #4a4160, #241d3a)"
              : state === "word-locked"
                ? "radial-gradient(circle at 35% 30%, #6b5a9e, #372a63)"
                : "radial-gradient(circle at 35% 30%, #ff7d7d, #c81e3c 70%)",
          border: "3px solid #ffd24a",
          outline: "2.5px solid var(--outline)",
          boxShadow: state === "open" ? undefined : "0 4px 0 0 var(--outline)",
        }}
        aria-hidden
      >
        <span className="text-2xl leading-none">{state === "word-locked" ? "🔑" : state === "locked" ? "🔒" : g.emoji}</span>
      </div>

      {/* level number chip */}
      <span
        className="display absolute left-1/2 top-[66px] -translate-x-1/2 rounded-full px-2 py-0.5 text-[8px]"
        style={{ background: "#0c0722", color: "#e8ddff", border: `1.5px solid ${accent}` }}
        aria-hidden
      >
        LV {spec.index + 1}
      </span>

      {/* action chip */}
      {state === "open" && (
        <span
          className="display absolute left-1/2 top-[112px] -translate-x-1/2 animate-pulse whitespace-nowrap rounded-full px-3 py-1 text-[9px]"
          style={{ background: "var(--brand-b)", color: "#1a0b24", border: "2px solid var(--outline)" }}
          aria-hidden
        >
          ▶ PLAY
        </span>
      )}
      {state === "word-locked" && (
        <span
          className="display absolute left-1/2 top-[112px] -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1 text-[9px]"
          style={{ background: "#0c0722", color: "#ffd24a", border: "2px solid #ffd24a" }}
          aria-hidden
        >
          +{needWords} {needWords === 1 ? "WORD" : "WORDS"}
        </span>
      )}
    </div>
  );

  const wrapperStyle: React.CSSProperties = { left: `${x}%`, transform: "translateX(-50%)" };

  return (
    <div className="relative h-[168px]">
      {state === "done" || state === "open" ? (
        <Link href={challengeHref(lang, spec.index)} aria-label={label} className="pressable absolute" style={wrapperStyle}>
          {island}
        </Link>
      ) : state === "word-locked" ? (
        <Link href={`/learn/${lang}`} aria-label={label} className="pressable absolute" style={wrapperStyle}>
          {island}
        </Link>
      ) : (
        <div aria-label={label} className="absolute" style={wrapperStyle}>
          {island}
        </div>
      )}
    </div>
  );
}

/**
 * The island itself — pure SVG, no filters: hex platform with a neon
 * rim and circuit traces, extruded cliff, rocky underside, anti-grav
 * glow, floating shards, seeded décor (antenna / crystals / vents).
 */
function TechnoIslandArt({
  accent,
  seed,
  frontier,
  done,
}: {
  accent: string;
  seed: () => number;
  frontier: boolean;
  done: boolean;
}) {
  const hasAntenna = seed() > 0.35;
  const antennaRight = seed() > 0.5;
  const hasCrystals = seed() > 0.4;
  const crystalsRight = seed() > 0.5;
  const hasVents = seed() > 0.5;
  const shardA = 10 + seed() * 16;
  const shardB = 150 + seed() * 30;

  return (
    <svg
      viewBox="0 0 196 150"
      width={196}
      height={150}
      style={frontier ? { filter: `drop-shadow(0 0 14px ${accent})` } : undefined}
      aria-hidden
    >
      {/* anti-grav glow */}
      <ellipse cx="98" cy="140" rx="44" ry="7" fill={accent} opacity="0.18" />
      <ellipse cx="98" cy="140" rx="26" ry="4.5" fill={accent} opacity="0.35" />

      {/* floating shards */}
      <polygon points={`${shardA},116 ${shardA + 12},112 ${shardA + 9},126 ${shardA + 2},124`} fill="#241a3d" stroke={accent} strokeWidth="1" opacity="0.85" />
      <polygon points={`${shardB},108 ${shardB + 10},105 ${shardB + 8},117`} fill="#241a3d" stroke={accent} strokeWidth="1" opacity="0.7" />

      {/* rocky underside */}
      <polygon points="34,84 162,84 146,110 116,132 98,140 80,131 52,108" fill="#241a3d" />
      <polyline points="52,96 78,116 98,124" fill="none" stroke="#170f30" strokeWidth="2.5" opacity="0.8" />
      <polyline points="142,96 120,118" fill="none" stroke="#170f30" strokeWidth="2.5" opacity="0.8" />
      <polyline points="88,106 96,118 106,112" fill="none" stroke={accent} strokeWidth="1.2" opacity="0.5" />

      {/* extruded platform edge */}
      <path d="M10 62 L54 84 L142 84 L186 62 L186 74 L142 96 L54 96 L10 74 Z" fill="#170f30" />
      {/* edge lights on the front face */}
      {[70, 98, 126].map((cx, i) => (
        <circle key={cx} cx={cx} cy="90" r="2" fill={accent} className="beacon-blink" style={{ animationDelay: `${i * 0.7}s` }} />
      ))}
      {hasVents && (
        <g fill="#0c0722">
          <rect x="58" y="87" width="7" height="2.4" rx="1" />
          <rect x="58" y="91" width="7" height="2.4" rx="1" />
        </g>
      )}

      {/* the platform top */}
      <polygon points="10,62 54,40 142,40 186,62 142,84 54,84" fill="#201640" />
      <polygon points="10,62 54,40 142,40 186,62 142,84 54,84" fill={accent} opacity="0.08" />
      {/* neon rim, double line */}
      <polygon points="10,62 54,40 142,40 186,62 142,84 54,84" fill="none" stroke={accent} strokeWidth="2.2" opacity="0.95" />
      <polygon points="20,62 58,44 138,44 176,62 138,80 58,80" fill="none" stroke={accent} strokeWidth="0.8" opacity="0.35" />

      {/* circuit traces */}
      <g stroke={accent} strokeWidth="1.1" fill="none" opacity="0.55">
        <polyline points="98,62 98,52 128,52" />
        <polyline points="82,66 60,66 48,60" />
        <polyline points="112,70 132,70" />
      </g>
      <g fill={accent} opacity="0.7">
        <circle cx="128" cy="52" r="1.8" />
        <circle cx="48" cy="60" r="1.8" />
        <circle cx="132" cy="70" r="1.8" />
      </g>

      {/* landing pad under the badge */}
      <ellipse cx="98" cy="62" rx="30" ry="15" fill="#0c0722" stroke={accent} strokeWidth="1.4" opacity="0.95" />
      <ellipse cx="98" cy="62" rx="22" ry="10.5" fill="none" stroke={accent} strokeWidth="1" strokeDasharray="4 3" opacity="0.5" />

      {/* seeded décor */}
      {hasAntenna && (
        <g transform={antennaRight ? "translate(158 0)" : "translate(30 0)"}>
          <line x1="0" y1="58" x2="0" y2="26" stroke="#6b5a9e" strokeWidth="2" />
          <line x1="-6" y1="34" x2="6" y2="34" stroke="#6b5a9e" strokeWidth="1.6" />
          <circle cx="0" cy="24" r="3" fill={accent} className="beacon-blink" />
        </g>
      )}
      {hasCrystals && (
        <g transform={crystalsRight ? "translate(146 0)" : "translate(40 0)"}>
          <polygon points="0,74 5,52 10,74" fill={accent} opacity="0.55" stroke={accent} strokeWidth="1" />
          <polygon points="9,76 13,62 17,76" fill={accent} opacity="0.4" stroke={accent} strokeWidth="1" />
        </g>
      )}
      {done && (
        <g transform="translate(170 0)">
          <line x1="0" y1="60" x2="0" y2="34" stroke="#6b5a9e" strokeWidth="2" />
          <polygon points="0,34 16,39 0,45" fill="var(--good)" stroke="var(--outline)" strokeWidth="1" />
        </g>
      )}
    </svg>
  );
}
