"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import type { VocabEntry } from "@/lib/types";
import { getHint, saveHint, type MemoryHint } from "@/lib/sketches";
import { publishSharedHint } from "@/lib/firebase/hints";
import { useLexi } from "@/lib/store";
import { CommunityHints } from "./CommunityHints";
import { SketchCanvas } from "./SketchCanvas";

export function MemoryHintLibrary({ entry }: { entry: VocabEntry }) {
  const marked = useLexi((state) => Boolean(state.sketched[entry.id]));
  const markSketched = useLexi((state) => state.markSketched);
  const [hint, setHint] = useState<MemoryHint | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const imageUrlRef = useRef<string | null>(null);

  const showHint = (next: MemoryHint | null) => {
    if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    const nextUrl = next?.image ? URL.createObjectURL(next.image) : null;
    imageUrlRef.current = nextUrl;
    setImageUrl(nextUrl);
    setHint(next);
  };

  useEffect(() => {
    let cancelled = false;
    void getHint(entry.id).then((saved) => {
      if (!cancelled) showHint(saved);
    });
    return () => {
      cancelled = true;
      if (imageUrlRef.current) URL.revokeObjectURL(imageUrlRef.current);
    };
  }, [entry.id]);

  const savePersonalHint = async (next: MemoryHint, share = false) => {
    await saveHint(entry.id, next);
    markSketched(entry.id);
    if (share) await publishSharedHint(entry.id, entry.lang, next);
    showHint(next);
    setEditing(false);
    setMessage(share ? "Saved and shared anonymously." : "Memory hint saved.");
  };

  return (
    <section className="mt-4">
      <div className="rounded-[24px] border-[3px] border-brand-a bg-glass-strong p-4 edge-glow">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="display text-[10px] text-brand-a">YOUR MEMORY HINT</p>
            <p className="mt-1 text-xs text-ink-faint">Drawing, text, or both</p>
          </div>
          <button
            onClick={() => setEditing((open) => !open)}
            aria-expanded={editing}
            className="pressable rounded-full bg-void px-4 py-2 text-xs font-bold text-brand-b"
          >
            {hint || marked ? "Edit" : "Create"}
          </button>
        </div>

        {(imageUrl || hint?.text) && !editing && (
          <div className="mt-4">
            {imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl} alt="Your memory hint drawing" className="h-52 w-full rounded-2xl bg-void-2 object-contain" />
            )}
            {hint?.text && <p className="mt-3 whitespace-pre-wrap rounded-2xl tint px-4 py-3 text-base font-semibold leading-relaxed text-ink">{hint.text}</p>}
          </div>
        )}

        {!imageUrl && !hint?.text && !editing && (
          <p className="mt-4 rounded-2xl tint px-4 py-5 text-center text-sm text-ink-faint">No personal hint yet.</p>
        )}

        <AnimatePresence initial={false}>
          {editing && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="mt-4 overflow-hidden">
              <SketchCanvas
                initialBlob={hint?.image}
                initialText={hint?.text}
                canShare
                onSave={(next, share) => savePersonalHint(next, share)}
                onSkip={() => setEditing(false)}
              />
            </motion.div>
          )}
        </AnimatePresence>
        {message && <p role="status" className="mt-3 text-center text-xs text-ink-dim">{message}</p>}
      </div>

      <CommunityHints entry={entry} hasPersonalHint={Boolean(hint || marked)} onAdopt={(next) => savePersonalHint(next)} />
    </section>
  );
}
