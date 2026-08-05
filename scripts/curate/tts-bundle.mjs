#!/usr/bin/env node
/**
 * Pre-generate native word audio for offline use.
 *
 * Fetches a pronunciation clip for every Japanese and Chinese headword and
 * writes it to public/tts/{lang}/{rank}.mp3, plus a manifest the client reads
 * to know which words have a bundled clip. French isn't bundled — on-device
 * voices read Latin script offline already.
 *
 * Resumable (skips files that already exist) and throttled with retry so a
 * rate-limit doesn't lose progress. Re-run until it reports 0 remaining.
 *
 *   node scripts/curate/tts-bundle.mjs           # all 600 per language
 *   node scripts/curate/tts-bundle.mjs --max 100 # just the first N per language
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const GEN = join(ROOT, "src", "data", "vocab", "generated");
const OUT = join(ROOT, "public", "tts");

const TL = { ja: "ja", zh: "zh-CN" };
const maxArg = process.argv.indexOf("--max");
const MAX = maxArg !== -1 ? Number(process.argv[maxArg + 1]) : Infinity;
const THROTTLE_MS = 140;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchClip(text, tl, attempt = 0) {
  const url =
    "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob" +
    `&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}&total=1&idx=0&textlen=${[...text].length}`;
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36",
        Referer: "https://translate.google.com/",
      },
    });
    if (res.status === 429 || res.status >= 500) throw new Error(`status ${res.status}`);
    if (!res.ok) throw new Error(`status ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (e) {
    if (attempt < 4) {
      await sleep(1000 * Math.pow(2, attempt)); // backoff on rate-limit
      return fetchClip(text, tl, attempt + 1);
    }
    throw e;
  }
}

/** Japanese clips are generated from kana — a bare kanji headword can be
    misread by TTS (何 alone comes out as "nan" instead of "nani"). The
    manifest is keyed by this same spoken text, which the client looks up. */
const speechText = (lang, e) => (lang === "ja" && e.kana ? e.kana : e.headword);

async function bundleLang(lang) {
  const tl = TL[lang];
  const entries = JSON.parse(readFileSync(join(GEN, `${lang}.json`), "utf8")).slice(0, MAX);
  const dir = join(OUT, lang);
  mkdirSync(dir, { recursive: true });

  const manifest = {};
  let made = 0;
  let remaining = 0;
  for (const e of entries) {
    const text = speechText(lang, e);
    const file = join(dir, `${e.freqRank}.mp3`);
    manifest[text] = `/tts/${lang}/${e.freqRank}.mp3`;
    if (existsSync(file)) continue;
    try {
      const buf = await fetchClip(text, tl);
      writeFileSync(file, buf);
      made++;
      if (made % 25 === 0) console.log(`  ${lang}: ${made} new clips…`);
      await sleep(THROTTLE_MS);
    } catch {
      remaining++;
      delete manifest[text]; // no clip yet → not in manifest
    }
  }
  console.log(`${lang}: ${made} new, ${Object.keys(manifest).length}/${entries.length} bundled, ${remaining} failed`);
  return manifest;
}

const full = {};
for (const lang of Object.keys(TL)) full[lang] = await bundleLang(lang);
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "manifest.json"), JSON.stringify(full));
const total = Object.values(full).reduce((n, m) => n + Object.keys(m).length, 0);
console.log(`manifest.json written · ${total} clips bundled. Re-run to fetch any that failed.`);
