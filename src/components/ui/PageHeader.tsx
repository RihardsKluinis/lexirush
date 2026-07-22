"use client";

import { useRouter } from "next/navigation";
import { clsx } from "@/lib/clsx";

export function PageHeader({
  title,
  subtitle,
  back = true,
  backHref,
  right,
  className,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  backHref?: string;
  right?: React.ReactNode;
  className?: string;
}) {
  const router = useRouter();
  return (
    <header className={clsx("flex items-center gap-3 mb-6", className)}>
      {back && (
        <button
          aria-label="Go back"
          onClick={() => (backHref ? router.push(backHref) : router.back())}
          className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-[1.5px] border-glass-border bg-glass text-brand-a hover:bg-[var(--block-pink)]"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="display text-base leading-relaxed truncate text-brand-a">{title}</h1>
        {subtitle && <p className="text-sm text-ink-faint truncate">{subtitle}</p>}
      </div>
      {right}
    </header>
  );
}
