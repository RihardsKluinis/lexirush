"use client";

import { useEffect, useState } from "react";
import type { VocabEntry } from "@/lib/types";
import type { MemoryHint } from "@/lib/sketches";
import {
  dataUrlToBlob,
  listSharedHints,
  reportSharedHint,
  type SharedMemoryHint,
} from "@/lib/firebase/hints";
import { GlowButton } from "./ui/GlowButton";

const HIDDEN_KEY = "lexirush:hidden-community-hints";

function readHiddenHints(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function CommunityHints({
  entry,
  hasPersonalHint,
  onAdopt,
}: {
  entry: VocabEntry;
  hasPersonalHint: boolean;
  onAdopt: (hint: MemoryHint) => void | Promise<void>;
}) {
  const [hints, setHints] = useState<SharedMemoryHint[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listSharedHints(entry.id)
      .then((items) => {
        if (!cancelled) setHints(items.filter((item) => !readHiddenHints().has(item.id)));
      })
      .catch(() => {
        if (!cancelled) setMessage("Community hints could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entry.id]);

  const hide = (hintId: string) => {
    const hidden = readHiddenHints();
    hidden.add(hintId);
    localStorage.setItem(HIDDEN_KEY, JSON.stringify([...hidden].slice(-300)));
    setHints((current) => current.filter((hint) => hint.id !== hintId));
  };

  const adopt = async (hint: SharedMemoryHint) => {
    if (hasPersonalHint && !window.confirm("Replace your current memory hint with this community hint?")) return;
    setBusyId(hint.id);
    try {
      await onAdopt({ image: await dataUrlToBlob(hint.imageDataUrl), text: hint.text });
      setMessage("Saved as your personal memory hint.");
    } catch {
      setMessage("This hint could not be saved.");
    } finally {
      setBusyId(null);
    }
  };

  const report = async (hintId: string) => {
    setBusyId(hintId);
    try {
      await reportSharedHint(hintId);
      hide(hintId);
      setMessage("Reported and hidden. Thank you.");
    } catch {
      setMessage("The report could not be sent.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="mt-4 rounded-[24px] border-[2px] border-glass-border bg-glass p-4">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="display text-[10px] text-brand-a">COMMUNITY MEMORY HINTS</p>
          <p className="mt-1 text-xs text-ink-faint">Swipe sideways · shared anonymously</p>
        </div>
        <span className="display text-[9px] text-brand-b">{hints.length}</span>
      </div>

      {loading ? (
        <div className="mt-3 h-40 animate-pulse rounded-2xl tint" />
      ) : hints.length === 0 ? (
        <p className="mt-3 rounded-2xl tint px-4 py-5 text-center text-sm text-ink-faint">
          No shared hints for this word yet. Yours could be the first.
        </p>
      ) : (
        <div className="mt-3 flex snap-x snap-mandatory gap-3 overflow-x-auto pb-3">
          {hints.map((hint) => (
            <article key={hint.id} className="w-[82%] max-w-xs shrink-0 snap-center rounded-2xl bg-void-2 p-3" style={{ border: "2px solid var(--outline)" }}>
              {hint.imageDataUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={hint.imageDataUrl} alt="Anonymous community memory hint" className="h-44 w-full rounded-xl bg-glass-strong object-contain" />
              )}
              {hint.text && <p className="mt-3 whitespace-pre-wrap text-sm font-semibold leading-relaxed text-ink">{hint.text}</p>}
              <div className="mt-3 flex gap-2">
                <GlowButton full size="sm" disabled={busyId === hint.id} onClick={() => void adopt(hint)}>
                  Use this hint
                </GlowButton>
                <button onClick={() => hide(hint.id)} className="pressable rounded-full px-3 text-xs text-ink-faint" aria-label="Hide this hint">
                  Hide
                </button>
                <button onClick={() => void report(hint.id)} disabled={busyId === hint.id} className="pressable rounded-full px-2 text-xs text-bad" aria-label="Report this hint">
                  Report
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {message && <p role="status" className="mt-2 text-center text-xs text-ink-dim">{message}</p>}
    </section>
  );
}
