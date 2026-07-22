/** minimal clsx — joins truthy class fragments */
export function clsx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

const FIT_STEPS = ["text-2xl", "text-3xl", "text-4xl", "text-5xl"] as const;

/**
 * Text-size class that shrinks long headwords so they don't wrap into an
 * awkward orphan character (e.g. ありがとうございます at text-5xl). CJK
 * glyphs are square, so they hit the width limit much sooner than latin.
 * `largest` caps the size for contexts whose base is text-4xl.
 */
export function fitWordClass(text: string, cjk: boolean, largest: 4 | 5 = 5): string {
  const len = [...text].length;
  const idx = cjk
    ? len > 10
      ? 0
      : len > 7
        ? 1
        : len > 5
          ? 2
          : 3
    : len > 16
      ? 1
      : len > 11
        ? 2
        : 3;
  return FIT_STEPS[Math.min(idx, largest - 2)];
}
