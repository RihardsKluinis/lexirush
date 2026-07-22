"use client";

import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { PageHeader } from "@/components/ui/PageHeader";

const SOURCES = [
  {
    name: "JMdict / EDICT",
    role: "Japanese–English vocabulary, readings and senses (reference during curation)",
    license: "Creative Commons BY-SA 4.0",
    holder: "Electronic Dictionary Research and Development Group (EDRDG)",
    url: "https://www.edrdg.org/jmdict/j_jmdict.html",
    note: "This app's Japanese entries were curated with JMdict as a reference dictionary. Use of JMdict data is subject to the EDRDG licence statement.",
  },
  {
    name: "CC-CEDICT",
    role: "Mandarin–English vocabulary, pinyin and glosses (reference during curation)",
    license: "Creative Commons BY-SA 4.0",
    holder: "MDBG / CC-CEDICT contributors",
    url: "https://www.mdbg.net/chinese/dictionary?page=cc-cedict",
    note: "Attribution and share-alike obligations are preserved for any redistributed derived entries.",
  },
  {
    name: "FrequencyWords (OpenSubtitles)",
    role: "Word-frequency signal used to order packs across all three languages",
    license: "CC BY-SA 4.0 (lists); MIT (tooling)",
    holder: "Hermit Dave",
    url: "https://github.com/hermitdave/FrequencyWords",
    note: "Frequency ranks informed pack ordering; final ordering is hand-curated for usefulness.",
  },
  {
    name: "Tatoeba",
    role: "Candidate example-sentence inspiration during human review (pipeline only)",
    license: "CC BY 2.0 FR (sentence corpus)",
    holder: "Tatoeba contributors",
    url: "https://tatoeba.org/en/downloads",
    note: "Shipped example sentences are original compositions. Tatoeba audio is NOT used: per-clip licenses vary and many recordings are non-commercial or unlicensed for reuse.",
  },
  {
    name: "Wiktionary",
    role: "Cross-checking spellings, IPA, kana readings and pinyin during curation",
    license: "CC BY-SA 4.0",
    holder: "Wikimedia contributors",
    url: "https://en.wiktionary.org",
  },
  {
    name: "Lexique 3",
    role: "French lexical statistics (consulted; not redistributed)",
    license: "CC BY-NC — non-commercial",
    holder: "Boris New & Christophe Pallier",
    url: "http://www.lexique.org",
    note: "Because Lexique is non-commercial, this project does not embed Lexique data; French ordering derives from CC BY-SA frequency lists plus hand curation. Replace or license explicitly before any commercial use.",
  },
];

export default function AttributionPage() {
  return (
    <AppShell>
      <PageHeader title="Data & attribution" subtitle="Where LexiRush's language content comes from" backHref="/settings" />

      <GlassCard className="mb-4 p-5">
        <p className="text-sm leading-relaxed text-ink-dim">
          LexiRush ships a <span className="font-semibold text-ink">human-curated core vocabulary</span>: the 100-word
          packs, topic assignments, definitions and example sentences are editorial work, written and reviewed for this
          app. Open dictionaries and corpora listed below were used as references and quality checks during curation —
          their licenses are honored and gratefully acknowledged.
        </p>
      </GlassCard>

      <div className="flex flex-col gap-3">
        {SOURCES.map((s) => (
          <GlassCard key={s.name} className="p-5">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="display text-xs leading-relaxed">{s.name}</h2>
              <span className="shrink-0 rounded-full tint px-2.5 py-1 text-[10px] font-bold text-ink-dim">
                {s.license}
              </span>
            </div>
            <p className="mt-1 text-sm text-ink-dim">{s.role}</p>
            <p className="mt-1 text-xs text-ink-faint">© {s.holder}</p>
            {s.note && <p className="mt-2 text-xs leading-relaxed text-ink-faint">{s.note}</p>}
            <a
              href={s.url}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block text-xs font-semibold text-brand-b hover:underline"
            >
              {s.url} ↗
            </a>
          </GlassCard>
        ))}
      </div>

      <GlassCard className="mt-4 p-5">
        <h2 className="display text-xs leading-relaxed">Audio</h2>
        <p className="mt-1 text-sm leading-relaxed text-ink-dim">
          Pronunciation audio is generated on-device by your operating system&apos;s speech synthesis voices — no
          third-party recordings are redistributed. For production releases with recorded audio, commission native
          recordings or use a TTS provider whose license explicitly covers redistribution (see README data-strategy
          notes).
        </p>
      </GlassCard>
    </AppShell>
  );
}
