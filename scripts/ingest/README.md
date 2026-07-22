# LexiRush content pipeline

The app ships with a **curated core vocabulary** (`src/data/vocab/generated/*.json`),
built by `scripts/curate/build.mjs` from the reviewed word lists in
`scripts/curate/words-{fr,ja,zh}.mjs` (600 words per language, packs of 100).
Hand-written example sentences live in `scripts/curate/legacy/*.json` and are
merged in by headword; every other entry gets a grammatical template sentence
chosen by part of speech. Rebuild with:

```bash
node scripts/curate/build.mjs
```

The ingest scripts below exist to *assist* curation — they pull candidate data
from open sources, apply license checks, and emit review-ready JSON. Nothing
they output ships without human review.

```
candidates  ──►  human review / editing  ──►  src/data/vocab/generated/{fr,ja,zh}.json
```

## Scripts

All scripts are dependency-free Node (≥18). Output goes to `scripts/ingest/out/`.

| script | source | license | what it does |
| --- | --- | --- | --- |
| `frequency.mjs` | [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords) (OpenSubtitles) | CC BY-SA 4.0 | Downloads the 50k frequency list for `fr`, `ja` or `zh_cn` and emits the top-N with ranks. |
| `cedict.mjs` | [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) | CC BY-SA 4.0 | Parses a locally downloaded `cedict_ts.u8` into `{simplified, pinyin, glosses[]}` JSON. |
| `jmdict.mjs` | [JMdict_e](https://www.edrdg.org/jmdict/j_jmdict.html) (EDRDG) | CC BY-SA 4.0 | Parses a locally downloaded/unzipped `JMdict_e` XML into `{kanji, kana, glosses[]}` for common (`news1/ichi1/spec1`) entries. |
| `tatoeba.mjs` | [Tatoeba exports](https://tatoeba.org/en/downloads) | CC BY 2.0 FR (sentences); **per-clip** licenses for audio | Joins `sentences.csv` + `links.csv` into beginner-friendly EN↔target pairs; if `sentences_with_audio.csv` is present, keeps **only** clips whose license column is in the allowlist (`CC BY 4.0`, `CC BY-SA 4.0`, `CC0 1.0`). Unlicensed/NC clips are dropped. |

## Usage

```bash
# 1. frequency candidates (downloads directly)
node scripts/ingest/frequency.mjs fr 2000
node scripts/ingest/frequency.mjs ja 2000
node scripts/ingest/frequency.mjs zh_cn 2000

# 2. dictionaries (download + extract manually first — files are large)
#    CC-CEDICT: https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz
node scripts/ingest/cedict.mjs path/to/cedict_ts.u8
#    JMdict:    http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz  (gunzip first)
node scripts/ingest/jmdict.mjs path/to/JMdict_e

# 3. tatoeba sentence pairs (download + bunzip2 the CSV exports first)
node scripts/ingest/tatoeba.mjs --sentences sentences.csv --links links.csv --lang fra --audio sentences_with_audio.csv
```

## Licensing rules encoded here

- **Tatoeba sentences** are CC BY 2.0 FR → attribution required; kept in candidate
  metadata so shipped derivatives can attribute.
- **Tatoeba audio is NOT bulk-reusable.** Each clip has its own license (often
  CC BY-NC or none). `tatoeba.mjs` drops everything not explicitly in the allowlist.
- **JMdict / CC-CEDICT** are CC BY-SA → derived shipped entries must attribute
  (see `/attribution` in-app) and remain share-alike.
- **Lexique 3** is CC BY-NC → deliberately **not** used by any script. French
  frequency comes from the CC BY-SA OpenSubtitles lists instead.
- Example sentences that ship in the app are **original compositions** written
  during curation, so no sentence-corpus license flows into the app bundle.
