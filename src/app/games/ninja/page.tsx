"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { Mascot } from "@/components/Mascot";
import { FloatText, PixelBurst } from "@/components/Juice";
import { ChallengeBanner, ChallengeChip, ChallengeFinish, ChallengeResult, useLevelChallenge } from "@/components/LevelChallenge";
import { useRequireOnboarding } from "@/lib/hooks";
import { bestScore, gamesUnlocked, isActiveLearningWord, playableCount, useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import { DEFAULT_SCRIPT, displayUsesCjk, displayWord, LANGUAGE_META, VocabEntry } from "@/lib/types";
import { hashSeed } from "@/lib/random";
import { sfx } from "@/lib/audio";
import { clsx } from "@/lib/clsx";

/**
 * Word Ninja — fruit-slicer with a rotating target.
 *
 * Word tokens fly up in arcs. The TARGET (an English meaning) changes
 * every 6 seconds — swipe-slash only the words that match it; decoys
 * from your own collection fly alongside. A wrong slash costs one of
 * three hearts; letting a match fall just breaks the combo. Endless,
 * ramping spawn rate, double-slice bonuses in a single stroke.
 */

const HEARTS = 3;
const TARGET_MS = 6000;
const GRAV = 1050; // px/s²
const SLICE_R = 52; // blade hit radius around a token center
const TOKEN_LIFE_PAD = 90;

type Phase = "menu" | "run" | "over";

interface Token {
  id: number;
  entry: VocabEntry;
  label: string;
  cjk: boolean;
  hue: string;
  sliced: boolean;
  wrong: boolean;
}

interface Fx {
  key: number;
  x: number;
  y: number;
  text: string;
  good: boolean;
}

const TOKEN_COLORS = ["#ff9ad5", "#ffd24a", "#7cb8ff", "#c39bff", "#7ce8c3", "#ff8c69"];

export default function WordNinjaPage() {
  return (
    <Suspense fallback={null}>
      <WordNinja />
    </Suspense>
  );
}

function WordNinja() {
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
  const best = bestScore(scores, "ninja");

  const pool = useMemo(
    () => entriesForLang(lang).filter((e) => progress[e.id] && isActiveLearningWord(progress[e.id])),
    [lang, progress]
  );

  const [phase, setPhase] = useState<Phase>("menu");
  const [hearts, setHearts] = useState(HEARTS);
  const [points, setPoints] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [slicedCount, setSlicedCount] = useState(0);
  const [target, setTarget] = useState<VocabEntry | null>(null);
  const [targetKey, setTargetKey] = useState(0); // re-animates the prompt
  const [targetSeconds, setTargetSeconds] = useState(TARGET_MS / 1000);
  const [tokens, setTokens] = useState<Token[]>([]);
  const [fx, setFx] = useState<Fx[]>([]);
  const [shake, setShake] = useState(false);
  const [redFlash, setRedFlash] = useState(false);
  const challenge = useLevelChallenge("ninja");
  const [chResult, setChResult] = useState<ChallengeFinish | null>(null);

  const fieldRef = useRef<HTMLDivElement>(null);
  const bladeRef = useRef<SVGPolylineElement>(null);
  const timerBarRef = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const idRef = useRef(1);
  const fxKey = useRef(1);
  /** physics lives outside React: id → body */
  const bodies = useRef(new Map<number, { x: number; y: number; vx: number; vy: number; rot: number; vr: number }>());
  const els = useRef(new Map<number, HTMLDivElement>());
  const trail = useRef<{ x: number; y: number; t: number }[]>([]);
  const spawnAcc = useRef(0);
  const targetAcc = useRef(0);
  const targetSecondsRef = useRef(TARGET_MS / 1000);
  const runAge = useRef(0);
  const strokeHits = useRef({ n: 0, t: 0 });
  const targetRef = useRef<VocabEntry | null>(null);
  const tokensRef = useRef<Token[]>([]);
  const streakRef = useRef(0);
  const heartsRef = useRef(HEARTS);
  const phaseRef = useRef(phase);

  useEffect(() => {
    targetRef.current = target;
    tokensRef.current = tokens;
    streakRef.current = streak;
    heartsRef.current = hearts;
    phaseRef.current = phase;
  }, [target, tokens, streak, hearts, phase]);

  const multiplier = Math.min(5, 1 + Math.floor(streak / 4));

  useEffect(() => {
    if (ready && !unlock.unlocked) router.replace("/games");
  }, [ready, unlock.unlocked, router]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const pickTarget = useCallback(() => {
    const cur = targetRef.current;
    const options = pool.filter((e) => e.id !== cur?.id);
    const next = options[Math.floor(Math.random() * options.length)] ?? pool[0];
    setTarget(next);
    setTargetKey((k) => k + 1);
    targetAcc.current = 0;
    targetSecondsRef.current = TARGET_MS / 1000;
    setTargetSeconds(TARGET_MS / 1000);
    sfx.tick();
  }, [pool]);

  const start = () => {
    if (pool.length < 2) return;
    bodies.current.clear();
    els.current.clear();
    trail.current = [];
    spawnAcc.current = 600; // first token almost immediately
    targetAcc.current = 0;
    targetSecondsRef.current = TARGET_MS / 1000;
    runAge.current = 0;
    setTokens([]);
    setFx([]);
    setHearts(HEARTS);
    setPoints(0);
    setStreak(0);
    setBestStreak(0);
    setSlicedCount(0);
    setShake(false);
    setRedFlash(false);
    setChResult(null);
    const first = pool[Math.floor(Math.random() * pool.length)];
    setTarget(first);
    setTargetKey((k) => k + 1);
    setTargetSeconds(TARGET_MS / 1000);
    setPhase("run");
  };

  /* map challenge: hitting the 3★ score ends the run in triumph */
  useEffect(() => {
    if (phase === "run" && challenge.active && challenge.shouldEnd(points)) {
      sfx.fanfare();
      setPhase("over");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, phase, challenge.active]);

  const spawnToken = useCallback(() => {
    const field = fieldRef.current;
    const t = targetRef.current;
    if (!field || !t) return;
    const W = field.clientWidth;
    const H = field.clientHeight;
    // ~45% of tokens match the target so there's always something to slash
    const isTarget = Math.random() < 0.45;
    const distractors = pool.filter((e) => e.id !== t.id);
    const entry = isTarget ? t : distractors[Math.floor(Math.random() * distractors.length)] ?? t;
    const label = displayWord(entry, scriptPref);
    const token: Token = {
      id: idRef.current++,
      entry,
      label,
      cjk: displayUsesCjk(entry, scriptPref),
      hue: TOKEN_COLORS[hashSeed(entry.id) % TOKEN_COLORS.length],
      sliced: false,
      wrong: false,
    };
    const x = W * (0.15 + Math.random() * 0.7);
    // launch to a peak somewhere in the upper half, drifting toward center
    const peak = H * (0.25 + Math.random() * 0.35);
    const vy = -Math.sqrt(2 * GRAV * (H - peak));
    const vx = (W / 2 - x) * (0.25 + Math.random() * 0.4) + (Math.random() - 0.5) * 80;
    bodies.current.set(token.id, { x, y: H + 40, vx, vy, rot: (Math.random() - 0.5) * 20, vr: (Math.random() - 0.5) * 90 });
    setTokens((list) => [...list, token]);
  }, [pool, scriptPref]);

  const addFx = (x: number, y: number, text: string, good: boolean) => {
    const item = { key: fxKey.current++, x, y, text, good };
    setFx((f) => [...f.slice(-5), item]);
    setTimeout(() => setFx((f) => f.filter((i) => i.key !== item.key)), 900);
  };

  const removeToken = (id: number, after = 0) => {
    const drop = () => {
      bodies.current.delete(id);
      els.current.delete(id);
      setTokens((list) => list.filter((t) => t.id !== id));
    };
    if (after > 0) setTimeout(drop, after);
    else drop();
  };

  const slice = useCallback(
    (token: Token, x: number, y: number) => {
      if (token.sliced || phaseRef.current !== "run") return;
      const correct = token.entry.id === targetRef.current?.id;
      if (correct) {
        const now = performance.now();
        const inStroke = now - strokeHits.current.t < 420;
        strokeHits.current = { n: inStroke ? strokeHits.current.n + 1 : 1, t: now };
        const doubleHit = strokeHits.current.n >= 2;
        const nextStreak = streakRef.current + 1;
        const mult = Math.min(5, 1 + Math.floor(nextStreak / 4));
        const gained = 10 * mult * (doubleHit ? 2 : 1);
        sfx.pop();
        sfx.correct();
        if (doubleHit) sfx.levelUp();
        setPoints((p) => p + gained);
        setStreak(nextStreak);
        setBestStreak((b) => Math.max(b, nextStreak));
        setSlicedCount((c) => c + 1);
        setTokens((list) => list.map((t) => (t.id === token.id ? { ...t, sliced: true } : t)));
        addFx(x, y, doubleHit ? `DOUBLE SLICE! +${gained}` : `+${gained}`, true);
        removeToken(token.id, 380);
      } else {
        sfx.wrong();
        const nextHearts = heartsRef.current - 1;
        setHearts(nextHearts);
        setStreak(0);
        setShake(true);
        setRedFlash(true);
        setTimeout(() => {
          setShake(false);
          setRedFlash(false);
        }, 340);
        setTokens((list) => list.map((t) => (t.id === token.id ? { ...t, sliced: true, wrong: true } : t)));
        addFx(x, y, "−1 ❤", false);
        removeToken(token.id, 380);
        if (nextHearts <= 0) {
          sfx.collapse();
          setTimeout(() => setPhase("over"), 450);
        }
      }
    },
    []
  );

  /* the main loop: physics, spawning, target rotation, blade fade */
  useEffect(() => {
    if (phase !== "run") return;
    let last = performance.now();
    const step = (now: number) => {
      if (phaseRef.current !== "run") return;
      const dt = Math.min(40, now - last) / 1000;
      last = now;
      runAge.current += dt * 1000;
      const field = fieldRef.current;
      const H = field?.clientHeight ?? 400;

      // tokens fly
      for (const [id, b] of bodies.current) {
        b.vy += GRAV * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot += b.vr * dt;
        const el = els.current.get(id);
        if (el) el.style.transform = `translate(-50%, -50%) translate(${b.x}px, ${b.y}px) rotate(${b.rot}deg)`;
        if (b.y > H + TOKEN_LIFE_PAD && b.vy > 0) {
          // fell off — a lost match only breaks the combo
          const tok = tokensRef.current.find((t) => t.id === id);
          if (tok && !tok.sliced && tok.entry.id === targetRef.current?.id) setStreak(0);
          removeToken(id);
        }
      }

      // spawn: ramps from ~1.1s down to ~0.55s (gentler under reduced motion)
      spawnAcc.current += dt * 1000;
      const interval = Math.max(reduceMotion ? 900 : 550, (reduceMotion ? 1500 : 1100) - runAge.current / 90);
      if (spawnAcc.current >= interval && bodies.current.size < 9) {
        spawnAcc.current = 0;
        spawnToken();
      }

      // target rotation every 6s
      targetAcc.current += dt * 1000;
      if (targetAcc.current >= TARGET_MS) pickTarget();
      const secondsLeft = Math.max(0, Math.ceil((TARGET_MS - targetAcc.current) / 1000));
      if (secondsLeft !== targetSecondsRef.current) {
        targetSecondsRef.current = secondsLeft;
        setTargetSeconds(secondsLeft);
      }
      if (timerBarRef.current) {
        timerBarRef.current.style.width = `${Math.max(0, 100 - (targetAcc.current / TARGET_MS) * 100)}%`;
      }

      // blade trail decays
      const cutoff = now - 160;
      trail.current = trail.current.filter((p) => p.t > cutoff);
      if (bladeRef.current) {
        bladeRef.current.setAttribute("points", trail.current.map((p) => `${p.x},${p.y}`).join(" "));
      }

      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  /* blade input: swipe across the field */
  const onBlade = useCallback(
    (clientX: number, clientY: number) => {
      const field = fieldRef.current;
      if (!field || phaseRef.current !== "run") return;
      const rect = field.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      trail.current.push({ x, y, t: performance.now() });
      for (const tok of tokensRef.current) {
        if (tok.sliced) continue;
        const b = bodies.current.get(tok.id);
        if (!b) continue;
        const dx = b.x - x;
        const dy = b.y - y;
        if (dx * dx + dy * dy < SLICE_R * SLICE_R) slice(tok, b.x, b.y);
      }
    },
    [slice]
  );

  /* score recording */
  const recordedRef = useRef(false);
  useEffect(() => {
    if (phase === "over" && !recordedRef.current) {
      recordedRef.current = true;
      recordScore({
        game: "ninja",
        lang,
        score: points,
        detail: `${slicedCount} sliced · streak ${bestStreak}`,
        at: Date.now(),
      });
      if (challenge.active) setChResult(challenge.finish(points));
    }
    if (phase !== "over") recordedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  if (!ready || !unlock.unlocked) return null;

  const targetChangingSoon = targetSeconds <= 3;

  return (
    <AppShell accentClass={meta.accentClass} tabs={phase !== "run"} scriptLang={lang}>
      {/* ── menu ── */}
      {phase === "menu" && (
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <Mascot pose="idle" size={88} />
          <h1 className="display mt-5 text-2xl text-brand-a">WORD NINJA</h1>
          <p className="mt-3 max-w-xs text-lg leading-snug text-ink-dim">
            Words fly. The target changes <span className="text-brand-b">every 6 seconds</span> — slash ONLY the words
            that match it. Decoys everywhere. A wrong slash costs a heart; you have three. It never ends until they do.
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
                ▶ DRAW THE BLADE
              </GlowButton>
              <Link href="/games" className="display text-[10px] text-ink-faint hover:text-brand-a">
                ← BACK TO ARCADE
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── run ── */}
      {phase === "run" && target && (
        <div className={clsx("flex min-h-[calc(100dvh-40px)] flex-col pb-4", shake && "screen-shake")}>
          {/* HUD */}
          <div className="display flex items-center justify-between text-[11px]">
            <button onClick={() => setPhase("menu")} aria-label="Quit run" className="glass pressable px-3 py-2 text-ink-faint">
              ✕
            </button>
            <div className={clsx("glass flex items-center gap-3 px-4 py-2", streak >= 8 && "fever-glow")}>
              <span key={points} className="score-bump text-brand-b">
                {points}
              </span>
              <span className={clsx(multiplier > 1 ? "text-brand-a" : "text-ink-faint")}>×{multiplier}</span>
            </div>
            <div className="glass px-3 py-2" aria-label={`${hearts} hearts left`}>
              {"❤".repeat(hearts)}
              <span className="opacity-25">{"❤".repeat(Math.max(0, HEARTS - hearts))}</span>
            </div>
          </div>
          {challenge.active && challenge.spec && <ChallengeChip spec={challenge.spec} score={points} />}

          {/* the dojo */}
          <div
            ref={fieldRef}
            onPointerDown={(e) => onBlade(e.clientX, e.clientY)}
            onPointerMove={(e) => (e.buttons > 0 || e.pointerType === "touch") && onBlade(e.clientX, e.clientY)}
            className="relative mt-2 flex-1 touch-none overflow-hidden select-none"
            style={{
              border: "3px solid var(--outline)",
              background: "linear-gradient(to top, var(--void-3) 0%, var(--void-2) 55%, var(--void) 100%)",
              minHeight: 320,
            }}
            aria-label="Slash arena — swipe across matching words"
          >
            {/* the whole arena glows warm before the target rotates, so the
                change never sneaks up mid-swipe */}
            <div
              className="pointer-events-none absolute inset-0 transition-opacity duration-500"
              style={{
                background:
                  "linear-gradient(to top, color-mix(in oklab, var(--block-yellow) 55%, transparent) 0%, color-mix(in oklab, var(--block-yellow) 22%, transparent) 100%)",
                opacity: targetChangingSoon ? 1 : 0,
              }}
              aria-hidden
            />
            {redFlash && <div className="pointer-events-none absolute inset-0 z-30" style={{ background: "color-mix(in oklab, var(--bad) 30%, transparent)" }} />}

            {/* flying word tokens */}
            <AnimatePresence>
              {tokens.map((tok) => (
                <motion.div
                  key={tok.id}
                  ref={(el) => {
                    if (el) els.current.set(tok.id, el);
                  }}
                  className="absolute left-0 top-0 will-change-transform"
                  initial={false}
                  style={{ transform: "translate(-9999px,-9999px)" }}
                >
                  <motion.div
                    animate={tok.sliced ? { scale: 1.35, rotate: tok.wrong ? -18 : 24, opacity: 0 } : { scale: 1, opacity: 1 }}
                    transition={{ duration: 0.36, ease: "easeOut" }}
                    className={clsx("display px-3 py-2 text-lg leading-none whitespace-nowrap", tok.cjk && meta.fontClass)}
                    style={{
                      background: `linear-gradient(160deg, color-mix(in oklab, ${tok.hue} 92%, #ffffff) 0%, ${tok.hue} 55%, color-mix(in oklab, ${tok.hue} 70%, #150d28) 100%)`,
                      border: "3px solid var(--outline)",
                      boxShadow: "0 4px 0 0 var(--outline), inset 2px 2px 0 rgba(255,255,255,0.45)",
                      color: "var(--ink-on-block)",
                    }}
                  >
                    {tok.label}
                  </motion.div>
                </motion.div>
              ))}
            </AnimatePresence>

            {/* slice effects */}
            {fx.map((f) => (
              <div key={f.key} className="pointer-events-none absolute z-20 -translate-x-1/2" style={{ left: f.x, top: f.y }}>
                {f.good && <PixelBurst className="left-1/2 top-0" />}
                <FloatText className={clsx("left-1/2 -translate-x-1/2 text-base", !f.good && "!text-bad")}>{f.text}</FloatText>
              </div>
            ))}

            {/* the blade */}
            <svg className="pointer-events-none absolute inset-0 z-10 h-full w-full">
              <polyline
                ref={bladeRef}
                fill="none"
                stroke="var(--brand-b)"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.9"
              />
            </svg>

            {slicedCount === 0 && (
              <p className="display pointer-events-none absolute inset-x-0 bottom-6 z-10 animate-pulse text-center text-[9px] text-ink-faint">
                ⚔ SWIPE THROUGH THE MATCHING WORDS ⚔
              </p>
            )}
          </div>

          {/* target prompt lives at the BOTTOM — right where thumbs and eyes rest */}
          <motion.div key={targetKey} initial={{ scale: 0.92 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 320, damping: 16 }}>
            <GlassCard
              bright={!targetChangingSoon}
              block={targetChangingSoon ? "yellow" : undefined}
              className={clsx(
                "mt-2 px-4 py-2.5 text-center transition-colors duration-300",
                targetChangingSoon && "edge-glow"
              )}
              aria-live="polite"
            >
              <div className="flex min-h-5 items-center justify-center">
                <AnimatePresence mode="wait" initial={false}>
                  {targetChangingSoon ? (
                    <motion.p
                      key={targetSeconds}
                      initial={{ scale: 0.8, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 1.15, opacity: 0 }}
                      className="display text-[10px] uppercase text-ink"
                    >
                      ⚡ New word in {targetSeconds}…
                    </motion.p>
                  ) : (
                    <motion.p
                      key="instruction"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="display text-[9px] uppercase text-ink-faint"
                    >
                      Slash the word for…
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
              <p className="mt-0.5 text-2xl font-bold leading-tight">{target.meaning}</p>
              <div className="tint mx-auto mt-2 h-2 w-4/5" style={{ border: "2px solid var(--outline)" }}>
                <div
                  ref={timerBarRef}
                  className="h-full transition-colors duration-300"
                  style={{ width: "100%", background: targetChangingSoon ? "var(--brand-a)" : "var(--brand-b)" }}
                />
              </div>
            </GlassCard>
          </motion.div>

          <p className="display mt-2 text-center text-[9px] text-ink-faint">
            STREAK {streak} 🔗 · WRONG SLASH −❤ · MISSED WORDS ONLY BREAK THE CHAIN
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
              score={points}
              result={chResult}
              isFirstWin={challenge.isFirstWin}
              onRetry={start}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <Mascot pose="sad" size={80} />
            <h1 className="display mt-5 text-xl text-brand-a">THE BLADE RESTS</h1>
            <p className="mt-3 text-lg text-ink-dim">
              <span className="display text-brand-b">{points} PTS</span> · {slicedCount} words sliced
            </p>
            <p className="display mt-2 text-[11px] text-ink-faint">BEST STREAK {bestStreak} 🔗</p>
            {best && points > best.score && <p className="pop-text display mt-2 text-[11px]">NEW BEST!</p>}
            <div className="mt-8 flex w-full max-w-xs flex-col gap-4">
              <GlowButton size="lg" full onClick={start}>
                ▶ SHARPEN & RETRY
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
