"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot } from "@/components/Mascot";
import { FloatText, PixelBurst } from "@/components/Juice";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, isActiveLearningWord, playableCount, useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import { DEFAULT_SCRIPT, displayUsesCjk, displayWord, LANGUAGE_META } from "@/lib/types";
import { shuffled } from "@/lib/random";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Pair Quest — concentration with a vocab twist.
 *
 * Word cards and meaning cards shuffle face-down into one grid. You
 * get a single 2-second peek, then it's all memory. Matching a pair
 * scores gold; back-to-back matches chain a combo. Finish fast for a
 * time bonus. Board size scales with your collection (up to 8 pairs).
 */

const MAX_PAIRS = 8;
const PEEK_MS = 2000;
const MISMATCH_MS = 700;

type Phase = "menu" | "peek" | "play" | "over";

interface Card {
  key: string;
  entryId: string;
  label: string;
  targetScript: boolean;
  side: "word" | "meaning";
}

export default function PairQuestPage() {
  return (
    <Suspense fallback={null}>
      <PairQuest />
    </Suspense>
  );
}

function PairQuest() {
  const ready = useRequireOnboarding();
  const router = useRouter();
  const progress = useLexi((s) => s.progress);
  const scores = useLexi((s) => s.scores);
  const recordScore = useLexi((s) => s.recordScore);
  const lang = useLexi((s) => s.profile.lastActiveLang);
  const scriptPref = useLexi((s) => s.profile.scriptPref) ?? DEFAULT_SCRIPT;
  const reduceMotion = useReducedMotion();

  const meta = LANGUAGE_META[lang];
  const unlock = gamesUnlocked(progress, lang);
  const playable = playableCount(progress, lang);
  const best = bestScore(scores, "pairs");

  const [phase, setPhase] = useState<Phase>("menu");
  const [cards, setCards] = useState<Card[]>([]);
  const [pairCount, setPairCount] = useState(0);
  const [up, setUp] = useState<number[]>([]);
  const [matched, setMatched] = useState<Set<string>>(new Set());
  const [combo, setCombo] = useState(0);
  const [points, setPoints] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [finalScore, setFinalScore] = useState(0);
  const [timeBonus, setTimeBonus] = useState(0);
  const [lastMatch, setLastMatch] = useState<{ entryId: string; text: string; key: number } | null>(null);
  const [mismatch, setMismatch] = useState(false);
  const challenge = useLevelChallenge("pairs");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);

  const locked = useRef(false);
  const flipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const elapsedRef = useRef(0);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  useEffect(
    () => () => {
      if (flipTimer.current) clearTimeout(flipTimer.current);
    },
    []
  );

  const start = () => {
    // one entry per distinct meaning so no two face-up meanings collide
    const pool = entriesForLang(lang).filter((e) => progress[e.id] && isActiveLearningWord(progress[e.id]));
    const seen = new Set<string>();
    const unique = shuffled(pool).filter((e) => {
      if (seen.has(e.meaning)) return false;
      seen.add(e.meaning);
      return true;
    });
    if (unique.length < 2) return;
    const picks = unique.slice(0, MAX_PAIRS);
    const deck: Card[] = shuffled(
      picks.flatMap((e) => [
        {
          key: `${e.id}-w`,
          entryId: e.id,
          label: displayWord(e, scriptPref),
          targetScript: displayUsesCjk(e, scriptPref),
          side: "word" as const,
        },
        { key: `${e.id}-m`, entryId: e.id, label: e.meaning, targetScript: false, side: "meaning" as const },
      ])
    );
    setCards(deck);
    setPairCount(picks.length);
    setUp([]);
    setMatched(new Set());
    setCombo(0);
    setPoints(0);
    setMistakes(0);
    elapsedRef.current = 0;
    setElapsed(0);
    setFinalScore(0);
    setTimeBonus(0);
    setChResult(null);
    locked.current = false;
    setPhase("peek");
    setTimeout(() => {
      if (phaseRef.current === "peek") setPhase("play");
    }, reduceMotion ? PEEK_MS + 1500 : PEEK_MS);
  };

  /* the clock counts up while playing */
  useEffect(() => {
    if (phase !== "play") return;
    const iv = setInterval(() => {
      elapsedRef.current += 1;
      setElapsed(elapsedRef.current);
    }, 1000);
    return () => clearInterval(iv);
  }, [phase]);

  const flip = (idx: number) => {
    if (phase !== "play" || locked.current) return;
    const card = cards[idx];
    if (matched.has(card.entryId) || up.includes(idx)) return;
    sfx.tick();
    const nowUp = [...up, idx];
    setUp(nowUp);
    if (nowUp.length < 2) return;

    locked.current = true;
    const [a, b] = nowUp.map((i) => cards[i]);
    if (a.entryId === b.entryId) {
      const nextCombo = combo + 1;
      const gained = 20 + (nextCombo - 1) * 10;
      const nextMatched = new Set(matched);
      nextMatched.add(a.entryId);
      flipTimer.current = setTimeout(() => {
        if (nextCombo >= 2) sfx.levelUp();
        else sfx.correct();
        setMatched(nextMatched);
        setCombo(nextCombo);
        setPoints(points + gained);
        setLastMatch({
          entryId: a.entryId,
          text: nextCombo >= 2 ? `+${gained} · COMBO ×${nextCombo} 🔥` : `+${gained}`,
          key: Date.now(),
        });
        setUp([]);
        locked.current = false;
        if (nextMatched.size >= pairCount) finish(points + gained);
      }, 260);
    } else {
      setMistakes((m) => m + 1);
      setMismatch(true);
      flipTimer.current = setTimeout(() => {
        sfx.wrong();
        setCombo(0);
        setUp([]);
        setMismatch(false);
        locked.current = false;
      }, MISMATCH_MS);
    }
  };

  const finish = (score: number) => {
    const bonus = Math.max(0, pairCount * 10 - elapsedRef.current) * 3;
    setTimeBonus(bonus);
    setFinalScore(score + bonus);
    sfx.fanfare();
    setTimeout(() => setPhase("over"), 700);
  };

  /* map challenge: hitting the 3★ score ends the run in triumph (finish plays the fanfare) */
  useEffect(() => {
    if (phase === "play" && challenge.active && matched.size < pairCount && challenge.shouldEnd(points)) {
      locked.current = true;
      finish(points);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, phase, challenge.active]);

  /* score recording */
  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "pairs",
        lang,
        score: finalScore,
        detail: `${pairCount} pairs · ${elapsed}s · ${mistakes} misses`,
        at: Date.now(),
      });
      if (challenge.active) setChResult(challenge.finish(finalScore));
    }
    if (phase !== "over") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (!ready || !unlock.unlocked) return null;

  const cols = cards.length <= 4 ? 2 : cards.length <= 9 ? 3 : 4;
  const inRound = phase === "peek" || phase === "play";

  return (
    <AppShell accentClass={meta.accentClass} tabs={!inRound} scriptLang={lang}>
      {/* ── menu ── */}
      {phase === "menu" && (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <Mascot pose="idle" size={88} />
          <h1 className="display mt-5 text-2xl text-brand-a">PAIR QUEST</h1>
          <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
            Words and meanings hide face-down in one grid. You get{" "}
            <span className="text-brand-b">one 2-second peek</span> — then it&apos;s all memory. Chain matches for
            combo gold and finish fast for a time bonus.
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
          {playable < 2 ? (
            <NotEnoughWords playable={playable} langName={meta.name} />
          ) : (
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ DEAL THE CARDS
              </GlowButton>
              <Link href="/games" className="display text-[10px] text-ink-faint hover:text-brand-a">
                ← BACK TO ARCADE
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── board ── */}
      {inRound && (
        <div className="flex min-h-[calc(100dvh-40px)] flex-col pb-4">
          {/* HUD */}
          <div className="display flex items-center justify-between text-[11px]">
            <button onClick={() => setPhase("menu")} aria-label="Quit round" className="glass pressable px-3 py-2 text-ink-faint">
              ✕
            </button>
            <div className="glass flex items-center gap-3 px-4 py-2">
              <span key={points} className="score-bump text-brand-b">
                {points}
              </span>
              {combo >= 2 && <span className="hype-text">🔥×{combo}</span>}
            </div>
            <div className="glass px-4 py-2 text-ink-dim">{elapsed}s</div>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={points} />}

          {phase === "peek" && (
            <p className="pop-text display mt-3 text-center text-sm">MEMORIZE! 👀</p>
          )}
          {phase === "play" && (
            <p className="display mt-3 text-center text-[9px] uppercase text-ink-faint">
              Match each word to its meaning · {matched.size}/{pairCount} pairs
            </p>
          )}

          <div
            className={clsx(
              "mt-3 grid flex-none gap-2",
              cols === 2 && "grid-cols-2",
              cols === 3 && "grid-cols-3",
              cols === 4 && "grid-cols-4"
            )}
          >
            {cards.map((card, idx) => {
              const isMatched = matched.has(card.entryId);
              const faceUp = phase === "peek" || isMatched || up.includes(idx);
              return (
                <button
                  key={card.key}
                  onClick={() => flip(idx)}
                  disabled={phase !== "play" || isMatched}
                  aria-label={faceUp ? card.label : "Face-down card"}
                  className={clsx(
                    "pressable relative flex min-h-24 items-center justify-center px-1.5 py-2 text-center leading-tight",
                    faceUp
                      ? card.side === "word"
                        ? "block-lilac"
                        : "block-yellow"
                      : "glass hover:bg-glass-strong",
                    isMatched && "opacity-55",
                    mismatch && up.includes(idx) && "px-shake"
                  )}
                  style={{
                    border: "3px solid var(--outline)",
                    boxShadow: "0 4px 0 0 var(--outline)",
                    transition: "background 120ms steps(3, end), opacity 200ms steps(3, end)",
                  }}
                >
                  {faceUp ? (
                    <span
                      className={clsx(
                        card.side === "word" ? "text-lg font-bold" : "text-sm",
                        card.targetScript && meta.fontClass
                      )}
                    >
                      {card.label}
                    </span>
                  ) : (
                    <span className="display text-xl text-ink-faint">?</span>
                  )}
                  {isMatched && lastMatch?.entryId === card.entryId && (
                    <>
                      <PixelBurst key={lastMatch.key} className="left-1/2 top-1/2" />
                      {card.side === "word" && (
                        <FloatText key={lastMatch.key + 1} className="-top-3 left-1/2 -translate-x-1/2 text-sm">
                          {lastMatch.text}
                        </FloatText>
                      )}
                    </>
                  )}
                </button>
              );
            })}
          </div>

          <p className="display mt-3 text-center text-[9px] text-ink-faint">
            {mistakes} MISSES · COMBO PAYS +10 EACH LINK
          </p>
        </div>
      )}

      {/* ── over ── */}
      {phase === "over" &&
        (challenge.active && challenge.spec && chResult ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 py-10 text-center">
            <Mascot pose={chResult.stars > 0 ? "cheer" : "happy"} size={80} />
            <ChallengeResult
              spec={challenge.spec}
              lang={challenge.lang}
              score={finalScore}
              result={chResult}
              isFirstWin={challenge.isFirstWin}
              onRetry={start}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <Mascot pose="cheer" size={80} />
            <h1 className="display mt-5 text-xl text-brand-a">ALL PAIRS FOUND!</h1>
            <p className="mt-3 text-lg text-ink-dim">
              <span className="display text-brand-b">{finalScore} PTS</span> · {pairCount} pairs in {elapsed}s
            </p>
            <p className="display mt-2 text-[11px] text-ink-faint">
              {timeBonus > 0 ? `⏱ TIME BONUS +${timeBonus}` : `${mistakes} misses — tighter next time!`}
            </p>
            {best && finalScore > best.score && <p className="pop-text display mt-2 text-[11px]">NEW BEST!</p>}
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ SHUFFLE AGAIN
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

function NotEnoughWords({ playable, langName }: { playable: number; langName: string }) {
  return (
    <div className="mt-8 w-full max-w-xs">
      <GlassCard block="pink" className="p-4 text-center">
        <p className="display text-[10px] leading-relaxed">NOT ENOUGH WORDS</p>
        <p className="mt-2 text-sm text-ink-dim">
          Only {playable} of your {langName} words are active — the rest are shelved. Un-shelve some, or collect more.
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
  );
}
