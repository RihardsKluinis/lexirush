"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot, PixelSparkle } from "@/components/Mascot";
import { PixelBurst } from "@/components/Juice";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, isActiveLearningWord, playableCount, useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import {
  DEFAULT_SCRIPT,
  displayReading,
  displayUsesCjk,
  displayWord,
  LANGUAGE_META,
  ScriptPref,
  VocabEntry,
} from "@/lib/types";
import { shuffled } from "@/lib/random";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Spell Forge — build the word tile by tile.
 *
 * The meaning is your blueprint; the tiles are letters, kana or hanzi
 * with sneaky decoys mixed in. Tap them in order to forge the word —
 * fast forging pays a speed bonus, wrong tiles chip a heart (of
 * three). Ten words per shift at the forge.
 *
 * Words that don't split into 2–12 tiles in the current script fall
 * back to their reading (kana/pinyin), so even one-hanzi words play.
 */

const ROUNDS = 10;
const HEARTS = 3;
const MAX_TILES = 12;
const REVEAL_MS = 950;

type Phase = "menu" | "run" | "over";

interface Tile {
  id: number;
  ch: string;
}

interface SpellRound {
  entry: VocabEntry;
  units: string[];
  tiles: Tile[];
  cjk: boolean;
  /** shown small under the prompt so decoys never feel unfair */
  hint: string | null;
}

function unitCandidates(e: VocabEntry, pref: ScriptPref): { s: string; cjk: boolean; isDisplay: boolean }[] {
  const out = [{ s: displayWord(e, pref), cjk: displayUsesCjk(e, pref), isDisplay: true }];
  if (e.lang === "ja") {
    if (e.kana) out.push({ s: e.kana, cjk: true, isDisplay: false });
    if (e.romaji) out.push({ s: e.romaji, cjk: false, isDisplay: false });
  }
  if (e.lang === "zh" && e.pinyin) out.push({ s: e.pinyin, cjk: false, isDisplay: false });
  return out;
}

function unitsFor(e: VocabEntry, pref: ScriptPref): { units: string[]; cjk: boolean; isDisplay: boolean } | null {
  for (const c of unitCandidates(e, pref)) {
    const u = [...c.s.replace(/\s+/g, "").toLowerCase()];
    if (u.length >= 2 && u.length <= MAX_TILES) return { units: u, cjk: c.cjk, isDisplay: c.isDisplay };
  }
  return null;
}

const LATIN_FALLBACK = "abcdefghijklmnopqrstuvwxyz";

function buildRounds(pool: VocabEntry[], pref: ScriptPref, rand: () => number = Math.random): SpellRound[] {
  const eligible = pool
    .map((e) => ({ e, u: unitsFor(e, pref) }))
    .filter((x): x is { e: VocabEntry; u: NonNullable<ReturnType<typeof unitsFor>> } => x.u !== null);
  if (eligible.length === 0) return [];

  const rounds: SpellRound[] = [];
  let bag = shuffled(eligible, rand);
  let nextId = 1;
  for (let i = 0; i < ROUNDS; i++) {
    if (bag.length === 0) bag = shuffled(eligible, rand);
    const { e, u } = bag.pop()!;
    const needed = new Set(u.units);
    // decoys from siblings in the same script, never a char the word needs
    const decoyChars = new Set<string>();
    for (const other of shuffled(eligible, rand)) {
      if (other.e.id === e.id || other.u.cjk !== u.cjk) continue;
      for (const ch of other.u.units) if (!needed.has(ch)) decoyChars.add(ch);
      if (decoyChars.size >= 8) break;
    }
    if (!u.cjk) for (const ch of LATIN_FALLBACK) if (!needed.has(ch)) decoyChars.add(ch);
    const nDecoys = Math.max(0, Math.min(Math.min(4, MAX_TILES - u.units.length), decoyChars.size));
    const decoys = shuffled([...decoyChars], rand).slice(0, nDecoys);
    const tiles = shuffled(
      [...u.units, ...decoys].map((ch) => ({ id: nextId++, ch })),
      rand
    );
    const hint = u.isDisplay ? displayReading(e, pref) : e.headword;
    rounds.push({ entry: e, units: u.units, tiles, cjk: u.cjk, hint });
  }
  return rounds;
}

export default function SpellForgePage() {
  return (
    <Suspense fallback={null}>
      <SpellForge />
    </Suspense>
  );
}

function SpellForge() {
  const ready = useRequireOnboarding();
  const router = useRouter();
  const progress = useLexi((s) => s.progress);
  const scores = useLexi((s) => s.scores);
  const recordScore = useLexi((s) => s.recordScore);
  const lang = useLexi((s) => s.profile.lastActiveLang);
  const scriptPref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;

  const meta = LANGUAGE_META[lang];
  const unlock = gamesUnlocked(progress, lang);
  const playable = playableCount(progress, lang);
  const best = bestScore(scores, "spell");

  const [phase, setPhase] = useState<Phase>("menu");
  const [rounds, setRounds] = useState<SpellRound[]>([]);
  const [roundIdx, setRoundIdx] = useState(0);
  const [used, setUsed] = useState<Set<number>>(new Set());
  const [nextPos, setNextPos] = useState(0);
  const [hearts, setHearts] = useState(HEARTS);
  const [points, setPoints] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [wrongTile, setWrongTile] = useState<number | null>(null);
  const [reveal, setReveal] = useState<null | { gained: number; perfect: boolean }>(null);
  const challenge = useLevelChallenge("spell");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);

  const roundStart = useRef(0);
  const roundWrong = useRef(false);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shakeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const playablePool = useMemo(
    () => entriesForLang(lang).filter((e) => progress[e.id] && isActiveLearningWord(progress[e.id])),
    [lang, progress]
  );
  const forgeable = useMemo(
    () => playablePool.filter((e) => unitsFor(e, scriptPref) !== null).length,
    [playablePool, scriptPref]
  );

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      if (shakeTimer.current) clearTimeout(shakeTimer.current);
    },
    []
  );

  const start = () => {
    const rs = buildRounds(playablePool, scriptPref);
    if (rs.length === 0) return;
    setRounds(rs);
    setRoundIdx(0);
    setUsed(new Set());
    setNextPos(0);
    setHearts(HEARTS);
    setPoints(0);
    setCompleted(0);
    setWrongTile(null);
    setReveal(null);
    setChResult(null);
    roundStart.current = performance.now();
    roundWrong.current = false;
    setPhase("run");
  };

  /* map challenge: hitting the 3★ score ends the run in triumph */
  useEffect(() => {
    if (phase === "run" && challenge.active && challenge.shouldEnd(points)) {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
      sfx.fanfare();
      setPhase("over");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, phase, challenge.active]);

  const round = rounds[roundIdx];

  const tap = (tile: Tile) => {
    if (phase !== "run" || !round || reveal || used.has(tile.id)) return;
    if (tile.ch === round.units[nextPos]) {
      sfx.tick();
      const nowUsed = new Set(used);
      nowUsed.add(tile.id);
      setUsed(nowUsed);
      const pos = nextPos + 1;
      setNextPos(pos);
      if (pos >= round.units.length) {
        // forged!
        const secs = (performance.now() - roundStart.current) / 1000;
        const perfect = !roundWrong.current;
        const gained = round.units.length * 12 + Math.max(0, Math.round(12 - secs)) * 3 + (perfect ? 10 : 0);
        sfx.correct();
        if (perfect) sfx.levelUp();
        setPoints((p) => p + gained);
        setCompleted((c) => c + 1);
        setReveal({ gained, perfect });
        advanceTimer.current = setTimeout(() => {
          setReveal(null);
          if (roundIdx + 1 >= rounds.length) {
            sfx.fanfare();
            setPhase("over");
          } else {
            setRoundIdx((i) => i + 1);
            setUsed(new Set());
            setNextPos(0);
            roundStart.current = performance.now();
            roundWrong.current = false;
          }
        }, REVEAL_MS);
      }
    } else {
      sfx.wrong();
      roundWrong.current = true;
      setWrongTile(tile.id);
      shakeTimer.current = setTimeout(() => setWrongTile(null), 350);
      const nextHearts = hearts - 1;
      setHearts(nextHearts);
      if (nextHearts <= 0) {
        sfx.collapse();
        advanceTimer.current = setTimeout(() => setPhase("over"), 450);
      }
    }
  };

  /* score recording */
  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "spell",
        lang,
        score: points,
        detail: `${completed}/${rounds.length || ROUNDS} forged`,
        at: Date.now(),
      });
      if (challenge.active) setChResult(challenge.finish(points));
    }
    if (phase !== "over") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (!ready || !unlock.unlocked) return null;

  return (
    <AppShell accentClass={meta.accentClass} tabs={phase !== "run"} scriptLang={lang}>
      {/* ── menu ── */}
      {phase === "menu" && (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <Mascot pose="idle" size={88} />
          <h1 className="display mt-5 text-2xl text-brand-a">SPELL FORGE</h1>
          <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
            The meaning is your blueprint. <span className="text-brand-b">Forge the word tile by tile</span> — decoy
            tiles are mixed in, wrong taps chip a heart. Fast forging pays speed gold. Ten words per shift.
          </p>
          {best && (
            <p className="display mt-4 text-[11px] text-ink-faint">
              BEST <span className="text-brand-b">{best.score}</span> · {best.detail}
            </p>
          )}
          {challenge.active && challenge.spec && (
            <div className="mt-5 w-full max-w-xs">
              <ChallengeBanner spec={challenge.spec} />
            </div>
          )}
          {playable < 2 || forgeable < 1 ? (
            <div className="mt-8 w-full max-w-xs">
              <GlassCard block="pink" className="p-4 text-center">
                <p className="display text-[10px] leading-relaxed">NOT ENOUGH WORDS</p>
                <p className="mt-2 text-sm text-ink-dim">
                  {playable < 2
                    ? `Only ${playable} of your ${meta.name} words are active — the rest are shelved. Un-shelve some, or collect more.`
                    : `None of your active ${meta.name} words split into forgeable tiles yet — collect a few longer ones.`}
                </p>
              </GlassCard>
              <Link href="/collection" className="mt-3 block">
                <GlowButton variant="glass" full>
                  OPEN SHELF
                </GlowButton>
              </Link>
              <Link href="/games" className="mt-3 block display text-center text-[10px] text-ink-faint hover:text-brand-a">
                ← BACK TO ARCADE
              </Link>
            </div>
          ) : (
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ LIGHT THE FORGE
              </GlowButton>
              <Link href="/games" className="display text-[10px] text-ink-faint hover:text-brand-a">
                ← BACK TO ARCADE
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── run ── */}
      {phase === "run" && round && (
        <div className="flex min-h-[calc(100dvh-40px)] flex-col pb-4">
          {/* HUD */}
          <div className="display flex items-center justify-between text-[11px]">
            <button onClick={() => setPhase("menu")} aria-label="Quit run" className="glass pressable px-3 py-2 text-ink-faint">
              ✕
            </button>
            <div className="glass px-4 py-2">
              WORD <span className="text-brand-b">{roundIdx + 1}</span>/{rounds.length}
            </div>
            <div className="glass px-3 py-2" aria-label={`${hearts} hearts left`}>
              {"❤".repeat(hearts)}
              <span className="opacity-25">{"❤".repeat(Math.max(0, HEARTS - hearts))}</span>
            </div>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={points} />}

          {/* blueprint */}
          <GlassCard bright className="relative mt-3 px-4 py-4 text-center">
            <p className="display text-[9px] uppercase text-ink-faint">Forge this</p>
            <p className="mt-1 text-2xl font-bold leading-tight">{round.entry.meaning}</p>
            {round.hint && (
              <p className={clsx("mt-1 text-sm text-ink-dim", meta.fontClass)}>{round.hint}</p>
            )}
            {reveal && (
              <div className="pointer-events-none absolute inset-x-0 -top-3 z-20 flex justify-center">
                <span className={clsx("px-float pop-text display text-base", reveal.perfect && "hype-text")}>
                  {reveal.perfect ? `⚒️ PERFECT FORGE! +${reveal.gained}` : `+${reveal.gained}`}
                  <PixelSparkle className="ml-1 inline-block" />
                </span>
              </div>
            )}
          </GlassCard>

          {/* the anvil: slots fill as you tap */}
          <div className="relative mt-5 flex flex-wrap items-center justify-center gap-1.5">
            {reveal && <PixelBurst key={roundIdx} className="left-1/2 top-1/2" />}
            {round.units.map((ch, i) => (
              <span
                key={i}
                className={clsx(
                  "flex h-12 w-10 items-center justify-center text-xl font-bold",
                  round.cjk && meta.fontClass,
                  i < nextPos ? "block-mint" : "tint"
                )}
                style={{
                  border: `3px solid ${i === nextPos ? "var(--brand-b)" : "var(--outline)"}`,
                }}
              >
                {i < nextPos ? ch : ""}
              </span>
            ))}
          </div>
          {reveal && (
            <p className={clsx("mt-2 text-center text-lg", meta.fontClass)}>
              <span className="font-bold">{round.entry.headword}</span>{" "}
              <span className="text-sm text-ink-dim">— {round.entry.meaning}</span>
            </p>
          )}

          {/* the tile tray */}
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {round.tiles.map((tile) => (
              <button
                key={tile.id}
                onClick={() => tap(tile)}
                disabled={used.has(tile.id) || !!reveal}
                className={clsx(
                  "pressable glass flex h-13 w-12 items-center justify-center text-xl font-bold hover:bg-glass-strong",
                  round.cjk && meta.fontClass,
                  used.has(tile.id) && "invisible",
                  wrongTile === tile.id && "px-shake !bg-bad"
                )}
              >
                {tile.ch}
              </button>
            ))}
          </div>

          <p className="display mt-auto pt-4 text-center text-[9px] text-ink-faint">
            <span key={points} className="score-bump text-brand-b">
              {points}
            </span>{" "}
            PTS · WRONG TILES COST ❤ · SPEED PAYS GOLD
          </p>
        </div>
      )}

      {/* ── over ── */}
      {phase === "over" &&
        (challenge.active && challenge.spec && chResult ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 py-10 text-center">
            <Mascot pose={chResult.stars > 0 ? "cheer" : "sad"} size={80} />
            <ChallengeResult
              spec={challenge.spec}
              lang={challenge.lang}
              score={points}
              result={chResult}
              isFirstWin={challenge.isFirstWin}
              onRetry={start}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <Mascot pose={completed >= rounds.length && rounds.length > 0 ? "cheer" : "sad"} size={80} />
            <h1 className="display mt-5 text-xl text-brand-a">
              {completed >= rounds.length && rounds.length > 0 ? "SHIFT COMPLETE!" : "THE FORGE COOLED"}
            </h1>
            <p className="mt-3 text-lg text-ink-dim">
              <span className="display text-brand-b">{points} PTS</span> · {completed}/{rounds.length} words forged
            </p>
            {best && points > best.score && <p className="pop-text display mt-2 text-[11px]">NEW BEST!</p>}
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ NEXT SHIFT
              </GlowButton>
              <Link href="/games">
                <GlowButton variant="glass" full>
                  ARCADE
                </GlowButton>
              </Link>
            </div>
          </div>
        ))}
    </AppShell>
  );
}
