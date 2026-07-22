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
import { useLexi } from "@/lib/store";
import { entriesForLang } from "@/data/vocab";
import { LANGUAGE_META, LANGUAGES } from "@/lib/types";
import { clsx } from "@/lib/clsx";

type Filter = "all" | "learning" | "shelf" | "tricky";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Everything" },
  { id: "learning", label: "In rotation" },
  { id: "shelf", label: "On the shelf" },
  { id: "tricky", label: "Tricky" },
];

export default function CollectionPage() {
  const ready = useRequireOnboarding();
  const profile = useLexi((s) => s.profile);
  const progress = useLexi((s) => s.progress);
  const setLastActiveLang = useLexi((s) => s.setLastActiveLang);
  const [filter, setFilter] = useState<Filter>("all");

  if (!ready) return null;

  const lang = profile.lastActiveLang;
  const meta = LANGUAGE_META[lang];
  const all = entriesForLang(lang);
  const collected = all.filter((e) => progress[e.id]);
  const remaining = all.length - collected.length;

  const filtered = collected.filter((e) => {
    const p = progress[e.id];
    if (filter === "learning") return !p.shelved;
    if (filter === "shelf") return p.shelved;
    if (filter === "tricky") return p.difficult;
    return true;
  });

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
              {filtered.map((e, i) => (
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
