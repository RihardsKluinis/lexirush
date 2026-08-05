"use client";

import { useEffect, useRef, useState } from "react";
import { GlowButton } from "./ui/GlowButton";
import { clsx } from "@/lib/clsx";
import type { MemoryHint } from "@/lib/sketches";

const COLORS = ["#fdf2ff", "#ff6bc1", "#7cb8ff", "#ffd24a"];

/**
 * Touch-first drawing surface for private memory hints.
 * Strokes are kept as vectors for undo, rendered to a transparent PNG on save.
 */
export function SketchCanvas({
  onSave,
  onSkip,
  initialBlob,
  initialText = "",
  canShare = false,
}: {
  onSave: (hint: MemoryHint, share: boolean) => void | Promise<void>;
  onSkip?: () => void;
  initialBlob?: Blob | null;
  initialText?: string;
  canShare?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState(0);
  const strokes = useRef<{ color: string; points: { x: number; y: number }[] }[]>([]);
  const drawing = useRef(false);
  const [hasInk, setHasInk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [text, setText] = useState(initialText);
  const [share, setShare] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.scale(dpr, dpr);
    if (initialBlob) {
      const img = new Image();
      const url = URL.createObjectURL(initialBlob);
      img.onload = () => {
        ctx?.drawImage(img, 0, 0, rect.width, rect.height);
        URL.revokeObjectURL(url);
        setHasInk(true);
      };
      img.src = url;
    }
  }, [initialBlob]);

  const resolveColor = (c: string) => {
    if (!c.startsWith("var(")) return c;
    const name = c.slice(4, -1);
    return getComputedStyle(canvasRef.current!).getPropertyValue(name).trim() || "#fff";
  };

  const redraw = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.clearRect(0, 0, rect.width, rect.height);
    for (const s of strokes.current) drawStroke(ctx, s);
  };

  const drawStroke = (ctx: CanvasRenderingContext2D, s: { color: string; points: { x: number; y: number }[] }) => {
    if (s.points.length < 1) return;
    ctx.strokeStyle = resolveColor(s.color);
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(s.points[0].x, s.points[0].y);
    for (const p of s.points.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };

  const pos = (e: React.PointerEvent) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const start = (e: React.PointerEvent) => {
    e.preventDefault();
    canvasRef.current?.setPointerCapture(e.pointerId);
    drawing.current = true;
    strokes.current.push({ color: COLORS[color], points: [pos(e)] });
    setHasInk(true);
  };

  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return;
    const s = strokes.current[strokes.current.length - 1];
    s.points.push(pos(e));
    const ctx = canvasRef.current?.getContext("2d");
    if (ctx) drawStroke(ctx, { color: s.color, points: s.points.slice(-2) });
  };

  const end = () => {
    drawing.current = false;
  };

  const undo = () => {
    strokes.current.pop();
    if (strokes.current.length === 0) setHasInk(false);
    redraw();
  };

  const clear = () => {
    strokes.current = [];
    setHasInk(false);
    redraw();
  };

  const finishSave = async (image: Blob | null) => {
    try {
      setError(null);
      await onSave({ image, text: text.trim() }, share);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "This hint could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const save = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    if (!hasInk) {
      void finishSave(null);
      return;
    }
    canvas.toBlob((blob) => {
      if (blob) void finishSave(blob);
      else setSaving(false);
    }, "image/webp", 0.82);
  };

  return (
    <div>
      <div className="relative overflow-hidden rounded-[24px] border-[3px] border-brand-a bg-glass-strong edge-glow">
        <canvas
          ref={canvasRef}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerLeave={end}
          className="h-64 w-full touch-none cursor-crosshair"
          aria-label="Drawing canvas for your memory hint"
        />
        {!hasInk && (
          <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-ink-faint">
            Draw anything that will remind you of this word ✏️
          </p>
        )}
      </div>
      <label className="mt-3 block">
        <span className="display text-[9px] text-brand-a">TEXT MEMORY HINT</span>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={180}
          rows={3}
          placeholder="Write a phrase, story, sound-alike, or anything that helps you remember…"
          className="glass mt-2 w-full resize-none rounded-2xl px-4 py-3 text-sm leading-relaxed text-ink outline-none focus:edge-glow"
        />
        <span className="mt-1 block text-right text-[10px] text-ink-faint">{text.length}/180 · drawing, text, or both</span>
      </label>
      <div className="mt-3 flex items-center gap-2">
        <div className="flex gap-1.5" role="radiogroup" aria-label="Pen color">
          {COLORS.map((c, i) => (
            <button
              key={c}
              role="radio"
              aria-checked={color === i}
              aria-label={`Pen color ${i + 1}`}
              onClick={() => setColor(i)}
              className={clsx(
                "h-8 w-8 rounded-full border-2 pressable",
                color === i ? "border-ink scale-110" : "border-[rgba(74,23,12,0.2)]"
              )}
              style={{ background: c }}
            />
          ))}
        </div>
        <div className="flex-1" />
        <GlowButton variant="ghost" size="sm" onClick={undo} disabled={!hasInk}>
          Undo
        </GlowButton>
        <GlowButton variant="ghost" size="sm" onClick={clear} disabled={!hasInk}>
          Clear
        </GlowButton>
      </div>
      <div className="mt-3 flex gap-2">
        {onSkip && (
          <GlowButton variant="glass" full onClick={onSkip}>
            Skip
          </GlowButton>
        )}
        <GlowButton full onClick={save} disabled={(!hasInk && !text.trim()) || saving}>
          {saving ? "Saving…" : "Save hint"}
        </GlowButton>
      </div>
      {canShare && (
        <label className="mt-3 flex cursor-pointer items-start gap-2 rounded-2xl tint px-4 py-3 text-xs text-ink-dim">
          <input
            type="checkbox"
            checked={share}
            onChange={(event) => setShare(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[var(--acc-a)]"
          />
          <span>Share this hint anonymously with signed-in learners.</span>
        </label>
      )}
      {error && <p role="alert" className="mt-3 text-center text-xs text-bad">{error}</p>}
    </div>
  );
}
