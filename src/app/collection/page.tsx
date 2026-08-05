"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { GlassCard } from "@/components/ui/GlassCard";
import { GlowButton } from "@/components/ui/GlowButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { WordRow } from "@/components/WordRow";
import { Mascot } from "@/components/Mascot";
import { ScriptToggle } from "@/components/ScriptToggle";
import { useRequireOnboarding } from "@/lib/hooks";
import { isActiveLearningWord, useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import { LANGUAGE_META, LANGUAGES } from "@/lib/types";
import { mulberry32, shuffled } from "@/lib/random";
import { clsx } from "@/lib/clsx";

type Filter = "all" | "learning" | "shelf" | "tricky";
type Sort = "original" | "latest" | "mastery" | "random";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "learning", label: "In rotation" },
  { id: "shelf", label: "On the shelf" },
  { id: "tricky", label: "Tricky" },
];

const SORTS: { id: Sort; label: string }[] = [
  { id: "original", label: "Original" },
  { id: "latest", label: "Latest encountered" },
  { id: "mastery", label: "Needs practice first" },
  { id: "random", label: "Random" },
];

const STAGE_RANK = { new: 0, learning: 1, reviewing: 2, mastered: 3 } as const;

export default function CollectionPage() {
  const ready = useRequireOnboarding();
  const profile = useLexi((s) => s.profile);
  const progress = useLexi((s) => s.progress);
  const setLastActiveLang = useLexi((s) => s.setLastActiveLang);
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("original");
  const [randomSeed, setRandomSeed] = useState(() => Date.now());

  if (!ready) return null;

  const lang = profile.lastActiveLang;
  const meta = LANGUAGE_META[lang];
  const all = entriesForLang(lang);
  const collected = all.filter((e) => progress[e.id]);
  const remaining = all.length - collected.length;

  const filtered = collected.filter((e) => {
    const p = progress[e.id];
    if (filter === "learning") return isActiveLearningWord(p);
    if (filter === "shelf") return p.shelved;
    if (filter === "tricky") return p.difficult;
    return true;
  });

  const sorted = [...filtered];
  if (sort === "original") sorted.sort((a, b) => a.freqRank - b.freqRank);
  if (sort === "latest") sorted.sort((a, b) => progress[b.id].learnedAt - progress[a.id].learnedAt);
  if (sort === "mastery") {
    sorted.sort((a, b) => {
      const aProgress = progress[a.id];
      const bProgress = progress[b.id];
      return (
        Number(bProgress.difficult) - Number(aProgress.difficult) ||
        STAGE_RANK[aProgress.stage] - STAGE_RANK[bProgress.stage] ||
        aProgress.streak - bProgress.streak ||
        aProgress.reps - bProgress.reps ||
        aProgress.learnedAt - bProgress.learnedAt
      );
    });
  }
  if (sort === "random") {
    sorted.splice(0, sorted.length, ...shuffled(sorted, mulberry32(randomSeed)));
  }

  return (
    <AppShell accentClass={meta.accentClass}>
      <PageHeader
        title="Your shelf"
        subtitle={`${collected.length} ${meta.name} ${collected.length === 1 ? "word" : "words"} collected`}
        backHref="/home"
        right={<ScriptToggle lang={lang} size="sm" />}
      />

      {/* language chips */}
      <div className="mb-4 flex gap-2" role="tablist" aria-label="Language">
        {LANGUAGES.map((code) => {
          const m = LANGUAGE_META[code];
          const active = code === lang;
          return (
            <button
              key={code}
              role="tab"
              aria-selected={active}
              onClick={() => setLastActiveLang(code)}
              className={clsx(
                m.accentClass,
                "pressable rounded-full border-[1.5px] border-glass-border px-4 py-2 text-xs font-bold",
                active ? "glass-bright" : "bg-glass text-ink-dim"
              )}
            >
              {m.name}
            </button>
          );
        })}
      </div>

      {collected.length === 0 ? (
        <GlassCard block="pink" className="p-8 text-center">
          <Mascot pose="sad" size={72} />
          <p className="display mt-3 text-sm leading-relaxed">EMPTY SHELVES</p>
          <p className="mx-auto mt-2 max-w-xs text-sm text-ink-dim">
            Every word you pick up or already know lands here — your personal {meta.name} inventory.
          </p>
          <Link href={`/learn/${lang}`} className="mt-5 inline-block">
            <GlowButton size="lg">Pick up your first words</GlowButton>
          </Link>
        </GlassCard>
      ) : (
        <>
          {/* filters */}
          <div className="mb-4 flex flex-wrap gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                aria-pressed={filter === f.id}
                className={clsx(
                  "pressable rounded-full border-[1.5px] px-4 py-1.5 text-xs font-bold",
                  filter === f.id
                    ? "card-accent border-glass-border"
                    : "border-[var(--glass-border-soft)] bg-glass text-ink-dim hover:text-ink"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="mb-4">
            <p className="display mb-2 text-[9px] text-ink-faint">SORT SHELF</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Sort shelf">
              {SORTS.map((option) => (
                <button
                  key={option.id}
                  onClick={() => {
                    if (option.id === "random") setRandomSeed(Date.now());
                    setSort(option.id);
                  }}
                  aria-pressed={sort === option.id}
                  className={clsx(
                    "pressable rounded-full border-[1.5px] px-3 py-1.5 text-[11px] font-bold",
                    sort === option.id
                      ? "card-accent border-glass-border"
                      : "border-[var(--glass-border-soft)] bg-glass text-ink-dim hover:text-ink"
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          {filtered.length === 0 ? (
            <GlassCard className="p-6 text-center">
              <p className="text-sm text-ink-faint">
                {filter === "tricky"
                  ? "Nothing marked tricky — lucky you."
                  : filter === "shelf"
                    ? "Nothing shelved. Open a word and “Shelve it” to hide words you already know from the games."
                    : "Nothing here under this filter."}
              </p>
            </GlassCard>
          ) : (
            <div className="flex flex-col gap-3">
              {sorted.map((e, i) => (
                <WordRow key={e.id} entry={e} progress={progress[e.id]} blockIndex={i} />
              ))}
            </div>
          )}

          {remaining > 0 && (
            <Link href={`/learn/${lang}`} className="mt-5 block">
              <GlassCard className="pressable flex items-center justify-between p-5 hover:bg-void-3">
                <div>
                  <p className="display text-[10px] leading-relaxed">{remaining} more to discover</p>
                  <p className="text-xs text-ink-faint">the catalog goes to №{all.length}</p>
                </div>
                <span className="text-brand-a" aria-hidden>
                  →
                </span>
              </GlassCard>
            </Link>
          )}
        </>
      )}
    </AppShell>
  );
}
