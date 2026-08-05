import { ReviewMode, ReviewResult, VocabEntry, WordProgress, WordStage } from "./types";

/**
 * Adaptive spaced repetition.
 *
 * SM-2-style ease factor, but the grade blends three signals:
 *  - correctness (dominant)
 *  - learner confidence after reveal (hard / good / easy)
 *  - response time relative to a 3s–10s comfort band
 *
 * Words move new → learning (minute/hour steps) → reviewing (day steps)
 * → mastered (3+ week intervals with a stable streak). A miss demotes to
 * learning and shortens the runway without erasing history.
 */

const MIN = 1;
const HOUR = 60;
const DAY = 24 * HOUR;

/** learning steps in minutes */
const LEARNING_STEPS = [10 * MIN, 4 * HOUR, 1 * DAY];
const GRADUATE_INTERVAL = 2 * DAY;
const MASTERY_INTERVAL = 21 * DAY;
const MIN_EASE = 1.3;
const MAX_EASE = 3.0;

export function newWordProgress(wordId: string, lang: WordProgress["lang"], now = Date.now()): WordProgress {
  return {
    wordId,
    lang,
    stage: "learning",
    ease: 2.3,
    intervalMin: LEARNING_STEPS[0],
    dueAt: now + LEARNING_STEPS[0] * 60_000,
    reps: 0,
    lapses: 0,
    streak: 0,
    difficult: false,
    shelved: false,
    learnedAt: now,
    lastReviewedAt: now,
    avgResponseMs: 0,
  };
}

function speedFactor(responseMs: number): number {
  if (responseMs <= 0) return 0;
  if (responseMs < 3000) return +0.04;
  if (responseMs > 12000) return -0.06;
  if (responseMs > 8000) return -0.03;
  return 0;
}

export function applyReviewToProgress(p: WordProgress, r: ReviewResult): WordProgress {
  const now = r.at;
  const next: WordProgress = { ...p, reps: p.reps + 1, lastReviewedAt: now };
  next.avgResponseMs = p.avgResponseMs === 0 ? r.responseMs : Math.round(p.avgResponseMs * 0.7 + r.responseMs * 0.3);

  if (!r.correct) {
    next.lapses = p.lapses + 1;
    next.streak = 0;
    next.ease = Math.max(MIN_EASE, p.ease - 0.2);
    next.stage = "learning";
    next.intervalMin = LEARNING_STEPS[0];
    next.dueAt = now + next.intervalMin * 60_000;
    // repeated recent misses flag the word
    if (next.lapses >= 3 && next.reps < next.lapses * 3) next.difficult = true;
    return next;
  }

  next.streak = p.streak + 1;
  const confidenceDelta = (r.confidence - 1) * 0.08; // hard −0.08 · good 0 · easy +0.08
  next.ease = clamp(p.ease + confidenceDelta + speedFactor(r.responseMs), MIN_EASE, MAX_EASE);

  if (p.stage === "learning") {
    const idx = LEARNING_STEPS.findIndex((s) => s > p.intervalMin - 1);
    const nextIdx = idx === -1 ? LEARNING_STEPS.length : idx + (r.confidence === 2 ? 2 : 1);
    if (nextIdx >= LEARNING_STEPS.length) {
      next.stage = "reviewing";
      next.intervalMin = GRADUATE_INTERVAL;
    } else {
      next.intervalMin = LEARNING_STEPS[nextIdx];
    }
  } else {
    // day-scale growth, slightly damped for flagged-difficult words
    const damp = p.difficult ? 0.85 : 1;
    next.intervalMin = Math.round(p.intervalMin * next.ease * damp);
    if (r.confidence === 0) next.intervalMin = Math.round(p.intervalMin * 1.2);
    next.intervalMin = clamp(next.intervalMin, 1 * DAY, 180 * DAY);
    if (next.intervalMin >= MASTERY_INTERVAL && next.streak >= 4) {
      next.stage = "mastered";
      // Mastered words leave the active learning rotation automatically.
      next.shelved = true;
    } else next.stage = "reviewing";
    // a difficult word that hits a healthy streak sheds the flag
    if (next.difficult && next.streak >= 4) next.difficult = false;
  }

  // small fuzz so cards don't clump at identical times
  const fuzz = 1 + (Math.random() - 0.5) * 0.1;
  next.dueAt = now + Math.round(next.intervalMin * fuzz) * 60_000;
  return next;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

export function isDue(p: WordProgress, now = Date.now()): boolean {
  return p.dueAt <= now;
}

/** stable ordering: overdue-ness first, difficult words boosted */
export function sortDue(list: WordProgress[], now = Date.now()): WordProgress[] {
  return [...list].sort((a, b) => {
    const oa = (now - a.dueAt) * (a.difficult ? 1.5 : 1);
    const ob = (now - b.dueAt) * (b.difficult ? 1.5 : 1);
    return ob - oa;
  });
}

/**
 * Pick a review mode for a word. Early reps lean on recognition
 * (multiple choice, audio); later reps demand recall (typing, cloze).
 * Sketch modes are only offered when the learner saved a sketch.
 */
export function pickMode(p: WordProgress, entry: VocabEntry, hasSketch: boolean, rand = Math.random): ReviewMode {
  // a just-learned word (never practiced) gets the gentle memory card only —
  // flip to reveal, self-rate — before any quiz mode is asked of it
  if (p.reps === 0) return "flashcard";

  const recognition: ReviewMode[] = ["mc-target-to-english", "mc-english-to-target", "audio-identify", "pronunciation-match"];
  const recall: ReviewMode[] = ["cloze", "sketch-to-english", "sketch-to-target"];

  let pool: ReviewMode[];
  // early reps still keep the memory card in rotation alongside recognition
  if (p.stage === "learning" && p.reps < 2) pool = ["flashcard", ...recognition];
  else if (p.stage === "learning") pool = [...recognition, "cloze"];
  else if (p.stage === "reviewing") pool = [...recognition.slice(0, 3), ...recall];
  else pool = recall.concat("cloze");

  if (!hasSketch) pool = pool.filter((m) => !m.startsWith("sketch"));
  // pronunciation-match needs a distinct reading to be meaningful
  if (!entry.kana && !entry.pinyin && !entry.ipa) pool = pool.filter((m) => m !== "pronunciation-match");
  if (pool.length === 0) pool = ["mc-target-to-english"];
  return pool[Math.floor(rand() * pool.length)];
}

/** human-friendly interval label for the review feedback footer */
export function intervalLabel(minutes: number): string {
  if (minutes < HOUR) return `${Math.round(minutes)} min`;
  if (minutes < DAY) return `${Math.round(minutes / HOUR)} h`;
  const days = minutes / DAY;
  if (days < 30) return `${Math.round(days)} d`;
  return `${(days / 30).toFixed(1)} mo`;
}

export function stageLabel(stage: WordStage): string {
  return { new: "New", learning: "Learning", reviewing: "Reviewing", mastered: "Mastered" }[stage];
}
