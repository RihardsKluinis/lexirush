# LexiRush ⚡

**Collect the words you'll actually use.** A mobile-first, PWA-ready language-learning
app for English speakers studying **French**, **Japanese** and **Mandarin Chinese
(Simplified)** — a clean learning product fused with satisfying casual-game mechanics.

Warm retro-shop UI (cream paper, bubblegum pink, vermillion outlines, mustard & sky
blocks, chunky serif display type), a "words as collectible pieces" framing instead of
guilt-mechanic gamification, an adaptive spaced-repetition engine, private doodle hints,
and two arcade mini-games (Tower Stack and Word Army) that quiz **only the words on your
own shelf**.

---

## Feature map

| Area | What's inside |
| --- | --- |
| **Onboarding** | Language, pace and name in a 3-step retro flow |
| **Home** | "Today's ledger" (pieces collected today, days running — no goal rings or guilt), two direct actions (New words / Practice), shelf teaser, playroom |
| **Learning content** | 100 hand-curated "actually useful first" words per language with topic tags and frequency ranks; every entry has meaning, POS, rank, difficulty, IPA / kana + romaji / pinyin, an original example sentence with translation and word-by-word tappable breakdown |
| **Learn flow** | Continuous one-by-one browsing: word card → sentence with tap-to-inspect tokens → **Add to shelf** or **Already know →** (straight to inventory, no near-term reviews) → optional doodle hint → **Finish for now** always at the bottom |
| **Collection** | The "shelf": your full word inventory with pastel product cards and filters (in rotation / on the shelf / tricky) |
| **Review engine** | Adaptive SRS (accuracy + confidence + response time + lapses) with 8 modes: **memory card** (flip & self-rate — forced for just-learned words), sketch→English, sketch→target, MCQ both directions, audio identify, sentence cloze, pronunciation match. Practice never closes — with nothing due, it samples your collection for free reps |
| **Answer checking** | FR: diacritic/article tolerant · JA: kanji/kana/romaji (built-in romaji→kana) · ZH: hanzi or pinyin with tone marks, tone numbers, or toneless |
| **Mini-games** | Unlock at just **2 collected words** in the active language; question pools draw **exclusively from your own words** (option grid shrinks to match a tiny collection). **Tower Stack**: stack blocks, streak multipliers, seeded daily challenge, fail-state review of the missed word. **Word Army**: deterministic multiplier gates, wedge formation growth, boss-gate clash |
| **Audio** | **Native pronunciation for every word & sentence** — an on-device Web Speech voice when available, otherwise a native clip from the `/api/tts` proxy. Japanese & Chinese speak even with no OS voice pack. Pre-generated clips (`public/tts/`) + a service-worker audio cache make it work **offline**; slow replay throughout |
| **PWA** | Manifest + service worker (shell precache, offline review of learned words), installable on iOS/Android |
| **Accounts (optional)** | Firebase auth and Firestore sync for profile, learning progress, scores, coins, stickers, and quests; sketches stay private on each device |
| **Accessibility** | prefers-reduced-motion respected everywhere, focus-visible rings, no color-only feedback, ARIA on interactive widgets |

## Tech stack

- **Next.js 16** (App Router, TypeScript, Turbopack)
- **Tailwind CSS v4** with a CSS-variable design-token system (`src/app/globals.css`)
- **Framer Motion** for UI motion; **GSAP** for game juice (shake, particles)
- **Zustand** (persisted) for game/learning state
- **Firebase** (optional) for auth and cross-device progress sync

## Quick start

```bash
npm install
npm run dev      # http://localhost:3000
```

That's it — **no environment variables required.** The app runs fully local-first:
progress in `localStorage`, sketches in IndexedDB.

### Production build

```bash
npm run build && npm start
```

<!-- Legacy Supabase setup retained for migration reference.
## Enabling Supabase (optional cloud sync)

1. Create a project at [supabase.com](https://supabase.com).
2. Run the migration: paste `supabase/migrations/0001_init.sql` into the SQL editor
   (or `supabase db push` with the CLI). It creates `profiles`, `word_progress`,
   `reviews_log`, `game_scores`, `daily_stats`, the **private `sketches` bucket**,
   owner-only **RLS policies** on every table and storage path
   (`sketches/{userId}/{wordId}.png`), and a signup trigger.
3. Copy `.env.example` → `.env.local` and fill in:

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJ...
```

4. Restart. Users can now sign in via magic link in **Settings → Account & sync**.
   Local storage stays the source of truth; the client pushes debounced snapshots
   and merges on sign-in (freshest review wins).

-->

## Enabling Firebase (optional cloud sync)

1. Create a project in the [Firebase console](https://console.firebase.google.com/) and register a **Web app**.
2. Enable **Authentication → Email/Password** and **Google**, then create a **Cloud Firestore** database.
3. In Firestore Rules, publish owner-only access for each learner document:

```txt
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

4. Copy `.env.example` to `.env.local`, then add the public Firebase web-app configuration from **Project settings → Your apps**.
5. Add the same `NEXT_PUBLIC_FIREBASE_*` values in Vercel before deploying. Add the deployed domain to Firebase Authentication's authorized domains.

Account data remains local-first and syncs after sign-in. Firebase's free Spark plan supports Authentication and Firestore for small tests. Sketches remain in IndexedDB because Firebase Cloud Storage requires a billing-enabled plan.

## Content & data strategy

The shipping vocabulary is a **human-curated `core_vocab`** dataset
(`src/data/vocab/generated/{fr,ja,zh}.json`, ~100 entries each) — the first-100 packs
are picked for *real everyday usefulness*, not raw frequency order. Example sentences
are original compositions written for this app.

Curation was grounded in and cross-checked against open sources:

| Source | Used for | License |
| --- | --- | --- |
| [FrequencyWords / OpenSubtitles](https://github.com/hermitdave/FrequencyWords) | frequency signal for pack ordering | CC BY-SA 4.0 |
| [JMdict (EDRDG)](https://www.edrdg.org/jmdict/j_jmdict.html) | JA readings/senses verification | CC BY-SA 4.0 |
| [CC-CEDICT](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) | ZH pinyin/gloss verification | CC BY-SA 4.0 |
| [Tatoeba](https://tatoeba.org/en/downloads) | candidate sentence inspiration (pipeline only) | CC BY 2.0 FR; audio per-clip |
| [Wiktionary](https://en.wiktionary.org) | IPA / spelling checks | CC BY-SA 4.0 |
| [Lexique 3](http://www.lexique.org) | **not embedded** (CC BY-NC) — consulted conceptually only | CC BY-NC |

Full details in-app at **`/attribution`**.

**Audio:** pronunciation is native — an on-device Web Speech voice when the OS has one,
otherwise a clip served by the `/api/tts` proxy route (server-side, so no CORS wall).
For offline, `scripts/curate/tts-bundle.mjs` pre-generates Japanese & Chinese word clips
into `public/tts/{lang}/{rank}.mp3` (+ a `manifest.json` the client reads); the service
worker keeps a dedicated audio cache so any played word works with no connection, and
**Settings → Sound → Download audio for offline** warms it for your collected words.
Run `node scripts/curate/tts-bundle.mjs` (resumable) to (re)generate the bundle. Each
vocab entry also carries `source`/`license` metadata for commissioned audio later.

### Ingestion pipeline

`scripts/ingest/` contains dependency-free Node tools that download/parse
FrequencyWords, CC-CEDICT, JMdict and Tatoeba exports into review-ready candidate JSON
— including the per-clip audio license filter. See `scripts/ingest/README.md`.
Pipeline output feeds human review; nothing ships unreviewed.

Packs beyond 100 words: append entries with `freqRank` 101+ to the JSON files — packs,
topics, browsing and SRS pick them up automatically (`packOf()` groups by 100).

## Architecture

```
src/
  app/                      # App Router pages
    page.tsx                # cinematic landing
    onboarding/             # 3-step setup
    home/                   # dashboard
    language/[lang]/        # hub · topics/[topic] · packs/[pack]
    learn/[lang]/           # word-intro flow + sketch canvas
    review/[lang]/          # SRS session runner (7 modes)
    games/                  # hub · tower · army
    profile/ settings/ attribution/
  components/               # glass UI kit (Aurora, GlassCard, GlowButton, TabBar…)
  data/vocab/               # curated packs + typed loader & distractor picker
  lib/
    types.ts                # domain model + language/topic registries
    srs.ts                  # adaptive scheduler (SM-2 core, confidence/speed blend)
    answers.ts              # per-language normalization (romaji→kana, pinyin tones)
    audio.ts                # Web Speech + synthesized SFX (no audio assets)
    store.ts                # persisted Zustand store + selectors
    sketches.ts             # IndexedDB sketches (device-local on the free plan)
    firebase/               # optional Firebase client + Firestore sync
scripts/ingest/             # content pipeline (see its README)
public/sw.js                # offline service worker
```

### Design tokens

All theming lives in `globals.css` custom properties: cream paper (`--void`), maroon
ink (`--ink`), vermillion outlines (`--glass-border`) and retro block fills
(`--block-pink/yellow/blue/coral/lilac`). Display type is Fraunces (italic for hero
type), body is DM Sans. Language accents remap `--acc-a/--acc-b/--acc-pastel` via
`.lang-fr` (cobalt/sky), `.lang-ja` (rose/pink), `.lang-zh` (amber/mustard) —
components are accent-agnostic.

<!-- Legacy deployment notes retained for migration reference.
## Deployment

Works on any Node 18.18+ host with **server functions** — the app has a dynamic API
route (`/api/tts`, native-voice pronunciation), so a purely static export won't work.

For [Vercel](https://vercel.com) (recommended — zero config for Next.js):

1. Push the repo to GitHub/GitLab.
2. On vercel.com → **Add New → Project** → import the repo.
3. (Optional) add the two Supabase env vars under **Settings → Environment Variables**.
4. **Deploy.** No build config needed; `/api/tts` runs as a serverless function.

The service worker and manifest are served from `public/`; HTTPS is required for PWA
install and speech synthesis on some platforms. Other Node hosts (Railway, Render, Fly,
a VPS) work too: `npm run build && npm start`.

**Note:** `@supabase/supabase-js` v2.110 prefers Node ≥22 (warns on 20). Use a Node 22
build image to remove the warning.

-->

## Deployment

Vercel is recommended because LexiRush includes the dynamic `/api/tts` route.

1. Push the repository to GitHub or GitLab and import it in [Vercel](https://vercel.com).
2. In **Settings → Environment Variables**, add every `NEXT_PUBLIC_FIREBASE_*` value from `.env.example`.
3. Deploy, then add the resulting `*.vercel.app` hostname to Firebase Authentication's authorized domains.

No Firebase values are required for an anonymous, device-local test. HTTPS on Vercel also enables PWA installation.

## Roadmap notes

- Packs 2+ per language via the ingestion pipeline (curation-reviewed)
- Commissioned native audio with license metadata per clip
- Anonymous → magic-link account upgrade path
- Leaderboards for the daily Tower challenge

---

Built with 🖤 · content attribution at `/attribution`.
