#!/usr/bin/env node
/**
 * Build beginner-friendly EN↔target sentence-pair candidates from local
 * Tatoeba CSV exports (https://tatoeba.org/en/downloads — bunzip2 them first).
 *
 *   node scripts/ingest/tatoeba.mjs --sentences sentences.csv --links links.csv \
 *        --lang fra [--audio sentences_with_audio.csv]
 *
 * Licensing enforced here:
 *  - sentence text: CC BY 2.0 FR → attribution retained in output metadata
 *  - audio: PER-CLIP license. Only clips with a license in AUDIO_ALLOWLIST are
 *    kept; empty/NC/unknown licenses are dropped (not reusable outside Tatoeba).
 */
import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import readline from "node:readline";
import path from "node:path";

const AUDIO_ALLOWLIST = new Set(["CC BY 4.0", "CC BY-SA 4.0", "CC0 1.0"]);
const MAX_LEN = 48; // characters — keep candidates short and beginner-friendly

const args = parseArgs(process.argv.slice(2));
const target = args.lang ?? "fra"; // fra | jpn | cmn
if (!args.sentences || !args.links) {
  console.error("Usage: node tatoeba.mjs --sentences sentences.csv --links links.csv --lang fra [--audio sentences_with_audio.csv]");
  process.exit(1);
}

console.log("Pass 1/3: reading sentences…");
const eng = new Map();
const tgt = new Map();
await eachLine(args.sentences, (line) => {
  const [id, lang, ...rest] = line.split("\t");
  const text = rest.join("\t");
  if (!text || text.length > MAX_LEN) return;
  if (lang === "eng") eng.set(Number(id), text);
  else if (lang === target) tgt.set(Number(id), text);
});
console.log(`  ${tgt.size} short ${target} sentences, ${eng.size} short English sentences`);

let audioLicenses = null;
if (args.audio) {
  console.log("Pass 2/3: reading audio licenses…");
  audioLicenses = new Map();
  await eachLine(args.audio, (line) => {
    // sentence_id \t audio_id \t username \t license \t attribution_url
    const [sid, audioId, user, license] = line.split("\t");
    if (AUDIO_ALLOWLIST.has((license ?? "").trim())) {
      audioLicenses.set(Number(sid), { audioId: Number(audioId), user, license: license.trim() });
    }
  });
  console.log(`  ${audioLicenses.size} clips with verified reusable licenses`);
} else {
  console.log("Pass 2/3: skipped (no --audio file) — no audio will be attached");
}

console.log("Pass 3/3: joining translation links…");
const pairs = [];
const seen = new Set();
await eachLine(args.links, (line) => {
  const [aRaw, bRaw] = line.split("\t");
  const a = Number(aRaw);
  const b = Number(bRaw);
  const t = tgt.get(a);
  const e = eng.get(b);
  if (!t || !e || seen.has(a)) return;
  seen.add(a);
  const audio = audioLicenses?.get(a) ?? null;
  pairs.push({
    id: a,
    text: t,
    translation: e,
    license: "CC BY 2.0 FR",
    attribution: `https://tatoeba.org/en/sentences/show/${a}`,
    audio: audio
      ? { url: `https://tatoeba.org/audio/download/${audio.audioId}`, license: audio.license, by: audio.user }
      : null,
  });
});

const outDir = path.join(import.meta.dirname, "out");
await mkdir(outDir, { recursive: true });
const outFile = path.join(outDir, `tatoeba-${target}.json`);
await writeFile(
  outFile,
  JSON.stringify(
    {
      source: "Tatoeba (https://tatoeba.org)",
      license: "CC BY 2.0 FR (sentence text); per-clip licenses for audio (filtered)",
      generatedAt: new Date().toISOString(),
      count: pairs.length,
      withAudio: pairs.filter((p) => p.audio).length,
      pairs: pairs.slice(0, 20000),
    },
    null,
    2
  )
);
console.log(`Wrote ${Math.min(pairs.length, 20000)} candidate pairs (${pairs.filter((p) => p.audio).length} with reusable audio) → ${outFile}`);

function eachLine(file, fn) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({ input: createReadStream(file), crlfDelay: Infinity });
    rl.on("line", fn);
    rl.on("close", resolve);
    rl.on("error", reject);
  });
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (argv[i]?.startsWith("--")) out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}
