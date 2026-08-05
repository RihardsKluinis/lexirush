"use client";

import { Language, LANGUAGE_META } from "./types";
import { entriesForLang } from "@/data/vocab";

/**
 * Speech: Web Speech API with per-language locale voices.
 * SFX: tiny WebAudio synth (no assets) for game/review feedback.
 *
 * Both respect the user's sound settings; speech availability is
 * surfaced so the UI can render an intentional "no audio" state.
 */

let voiceCache: SpeechSynthesisVoice[] = [];
let voicesPromise: Promise<SpeechSynthesisVoice[]> | null = null;

function speechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

function refreshVoices(): SpeechSynthesisVoice[] {
  voiceCache = window.speechSynthesis.getVoices();
  return voiceCache;
}

/**
 * Voice discovery is flaky across engines: some populate getVoices()
 * synchronously, some only after `voiceschanged`, some never fire the
 * event at all. Listen AND poll, share one promise across callers, and
 * always write the result into the cache that bestVoice() reads.
 */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!speechSupported()) return Promise.resolve([]);
  if (voiceCache.length > 0 || refreshVoices().length > 0) return Promise.resolve(voiceCache);
  if (voicesPromise) return voicesPromise;
  voicesPromise = new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener("voiceschanged", onChange);
      clearInterval(poll);
      resolve(refreshVoices());
    };
    const onChange = () => {
      if (refreshVoices().length > 0) finish();
    };
    window.speechSynthesis.addEventListener("voiceschanged", onChange);
    let tries = 0;
    const poll = setInterval(() => {
      tries += 1;
      if (refreshVoices().length > 0 || tries >= 12) finish();
    }, 250);
  });
  return voicesPromise;
}

/** re-run a check whenever the engine's voice list changes */
export function onVoicesChanged(cb: () => void): () => void {
  if (!speechSupported()) return () => {};
  const handler = () => {
    refreshVoices();
    cb();
  };
  window.speechSynthesis.addEventListener("voiceschanged", handler);
  return () => window.speechSynthesis.removeEventListener("voiceschanged", handler);
}

/** voices whose lang tag is mislabeled but whose name gives them away
    (e.g. multilingual neural voices reported as en-US) */
const NAME_HINTS: Record<Language, RegExp> = {
  fr: /french|fran[cç]ais/i,
  ja: /japanese|日本語|nihongo/i,
  zh: /chinese|mandarin|中文|普通话|台湾|臺灣/i,
};

export function bestVoice(lang: Language): SpeechSynthesisVoice | null {
  const locale = LANGUAGE_META[lang].speechLocale;
  const short = locale.split("-")[0];
  const voices = voiceCache;
  const exact = voices.filter((v) => v.lang.replace("_", "-").toLowerCase() === locale.toLowerCase());
  const loose = voices.filter((v) => v.lang.toLowerCase().startsWith(short));
  const byName = voices.filter((v) => NAME_HINTS[lang].test(v.name));
  const pool = exact.length > 0 ? exact : loose.length > 0 ? loose : byName;
  if (pool.length === 0) return null;
  // prefer non-novelty, "natural/online" voices when present
  const ranked = [...pool].sort((a, b) => score(b) - score(a));
  return ranked[0];
  function score(v: SpeechSynthesisVoice) {
    let s = 0;
    if (/natural|online|neural/i.test(v.name)) s += 4;
    if (v.localService) s += 1;
    if (/google|microsoft/i.test(v.name)) s += 2;
    return s;
  }
}

export async function speechAvailable(lang: Language): Promise<boolean> {
  // Any browser can play audio: if there's no on-device voice for this
  // language, speak() fetches a native one from /api/tts. So audio is
  // effectively always available — a failed network clip just resets the
  // button rather than showing a permanent "no audio" state.
  void lang;
  return typeof window !== "undefined";
}

export interface SpeakOptions {
  rate?: number; // 1 = normal, 0.7 = slow replay
  onend?: () => void;
}

/* ── native audio: bundled clips + /api/tts fallback ────────── */

/** in-flight/finished blob-URL per (lang+text), so a word is fetched once */
const clipCache = new Map<string, Promise<string>>();
let currentAudio: HTMLAudioElement | null = null;

/** headword → bundled clip path, loaded once from public/tts/manifest.json */
type Manifest = Partial<Record<Language, Record<string, string>>>;
let manifestPromise: Promise<Manifest> | null = null;

function loadManifest(): Promise<Manifest> {
  if (typeof window === "undefined") return Promise.resolve({});
  if (!manifestPromise) {
    manifestPromise = fetch("/tts/manifest.json")
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
  }
  return manifestPromise;
}

/** path to a pre-generated offline clip for this text, if bundled;
    `alt` is a legacy manifest key to fall back to */
async function bundledClipUrl(text: string, lang: Language, alt?: string): Promise<string | null> {
  const m = await loadManifest();
  return m[lang]?.[text] ?? (alt ? m[lang]?.[alt] ?? null : null);
}

/**
 * TTS engines misread bare kanji: a lone 何 comes out as "nan" (or worse)
 * instead of "nani". For Japanese, single words are spoken from their kana
 * reading, which is unambiguous. Sentences pass through untouched — their
 * context disambiguates readings naturally.
 */
let jaKanaByHeadword: Map<string, string> | null = null;
function speechTextFor(text: string, lang: Language): string {
  if (lang !== "ja") return text;
  if (!jaKanaByHeadword) {
    jaKanaByHeadword = new Map();
    for (const e of entriesForLang("ja")) if (e.kana) jaKanaByHeadword.set(e.headword, e.kana);
  }
  return jaKanaByHeadword.get(text) ?? text;
}

function clipKey(lang: Language, text: string): string {
  return `${lang}:${text}`;
}

async function fetchClipUrl(text: string, lang: Language): Promise<string> {
  const key = clipKey(lang, text);
  const hit = clipCache.get(key);
  if (hit) return hit;
  const p = (async () => {
    const res = await fetch(`/api/tts?lang=${lang}&text=${encodeURIComponent(text)}`);
    if (!res.ok) throw new Error(`tts ${res.status}`);
    return URL.createObjectURL(await res.blob());
  })();
  clipCache.set(key, p);
  // don't cache a failed fetch — let the next tap retry
  p.catch(() => clipCache.delete(key));
  return p;
}

/** play an <audio> at a URL; resolves false if it couldn't start */
async function playClipUrl(url: string, opts: SpeakOptions): Promise<boolean> {
  try {
    if (currentAudio) {
      currentAudio.pause();
      currentAudio = null;
    }
    const audio = new Audio(url);
    // the source clips have no rate control — slow replay via playback rate
    audio.playbackRate = Math.min(1, Math.max(0.5, (opts.rate ?? 0.92) / 0.92));
    currentAudio = audio;
    let signalled = false;
    const done = () => {
      if (signalled) return;
      signalled = true;
      if (currentAudio === audio) currentAudio = null;
      opts.onend?.();
    };
    audio.onended = done;
    audio.onerror = done;
    await audio.play();
    return true;
  } catch {
    opts.onend?.();
    return false;
  }
}

/** play the server-fetched native clip for text */
async function speakViaNetwork(text: string, lang: Language, opts: SpeakOptions): Promise<boolean> {
  try {
    const url = await fetchClipUrl(text, lang);
    return await playClipUrl(url, opts);
  } catch {
    opts.onend?.();
    return false;
  }
}

/**
 * Warm the offline cache: fetch each bundled clip through the service worker
 * so it's available with no network. Used by "Download audio for offline".
 * Returns how many clips are now cached.
 */
export async function prefetchOfflineAudio(headwords: { text: string; lang: Language }[]): Promise<number> {
  const m = await loadManifest();
  const paths = new Set<string>();
  for (const { text, lang } of headwords) {
    const p = m[lang]?.[text];
    if (p) paths.add(p);
  }
  let ok = 0;
  for (const path of paths) {
    try {
      const res = await fetch(path, { cache: "force-cache" });
      if (res.ok) ok++;
    } catch {
      // offline / missing — skip
    }
  }
  return ok;
}

export async function speak(text: string, lang: Language, opts: SpeakOptions = {}): Promise<boolean> {
  if (typeof window === "undefined") return false;

  // JA words are spoken from kana so kanji can't be misread (何 → なに)
  const spoken = speechTextFor(text, lang);

  // 1. bundled native clip — best quality for JA/ZH and works fully offline
  // (legacy manifests were keyed by headword, so fall back to that key)
  const bundled = await bundledClipUrl(spoken, lang, text);
  if (bundled && (await playClipUrl(bundled, opts))) return true;

  const voices = speechSupported() ? await loadVoices() : [];
  const voice = speechSupported() ? bestVoice(lang) : null;

  // 2. No usable on-device voice? Fetch a native one from the server. This is
  // the normal path for Japanese/Chinese on machines with no CJK voice pack.
  if (!voice && (lang !== "fr" || voices.length === 0)) {
    if (await speakViaNetwork(spoken, lang, opts)) return true;
    if (!speechSupported()) return false;
    // network failed — fall through to whatever local voice exists (an
    // accented French read still beats silence)
  }

  const synth = window.speechSynthesis;
  // stop any queued utterance AND any playing network clip
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  // Chrome quirks: a synth stuck in "paused" swallows utterances, and a
  // speak() issued synchronously after cancel() is silently dropped —
  // resume, cancel, then queue on the next tick
  synth.resume();
  synth.cancel();
  await new Promise((r) => setTimeout(r, 40));

  const u = new SpeechSynthesisUtterance(spoken);
  if (voice) {
    u.voice = voice;
    u.lang = voice.lang;
  } else {
    u.lang = LANGUAGE_META[lang].speechLocale;
  }
  u.rate = opts.rate ?? 0.92;
  u.pitch = 1;
  let signalled = false;
  const done = () => {
    if (signalled) return;
    signalled = true;
    opts.onend?.();
  };
  u.onend = done;
  u.onerror = done; // never leave the play button stuck on a failed utterance
  synth.speak(u);
  return true;
}

export function stopSpeaking() {
  if (currentAudio) {
    currentAudio.pause();
    currentAudio = null;
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

/* ── synthesized SFX ────────────────────────────────────────── */

let ctx: AudioContext | null = null;
let sfxVolume = 0.8;
let sfxEnabled = true;

export function configureSfx(enabled: boolean, volume: number) {
  sfxEnabled = enabled;
  sfxVolume = volume;
}

function audioCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/**
 * Browsers keep a fresh AudioContext suspended until a user gesture.
 * Create and resume it on the first pointer/key interaction so the very
 * first game sound isn't swallowed; also warm the speech voice list.
 */
export function primeAudio() {
  if (typeof window === "undefined") return;
  void loadVoices();
  const unlock = () => {
    audioCtx();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

function tone(freq: number, dur: number, type: OscillatorType, delay = 0, gainMul = 1) {
  const ac = audioCtx();
  if (!ac || !sfxEnabled || sfxVolume <= 0) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(0.22 * sfxVolume * gainMul, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  osc.connect(gain).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  correct() {
    tone(660, 0.16, "sine");
    tone(880, 0.22, "sine", 0.07);
  },
  wrong() {
    tone(220, 0.25, "triangle");
    tone(160, 0.3, "triangle", 0.06);
  },
  stack() {
    tone(340, 0.1, "square", 0, 0.5);
    tone(520, 0.14, "sine", 0.03);
  },
  pop() {
    tone(760, 0.09, "sine", 0, 0.6);
  },
  levelUp() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, "sine", i * 0.09));
  },
  collapse() {
    tone(300, 0.35, "sawtooth", 0, 0.4);
    tone(150, 0.5, "sawtooth", 0.08, 0.5);
    tone(80, 0.6, "triangle", 0.16, 0.6);
  },
  march() {
    tone(440, 0.08, "square", 0, 0.35);
  },
  fanfare() {
    [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, "sine", i * 0.1));
  },
  tick() {
    tone(900, 0.05, "sine", 0, 0.3);
  },
};
