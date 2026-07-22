"use client";

import { clsx } from "@/lib/clsx";

type Variant = "primary" | "glass" | "ghost" | "danger";

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: "sm" | "md" | "lg";
  full?: boolean;
};

const sizes = {
  sm: "px-4 py-2 text-sm",
  md: "px-6 py-3 text-[15px]",
  lg: "px-8 py-3.5 text-base",
};

export function GlowButton({
  variant = "primary",
  size = "md",
  full,
  className,
  children,
  ...rest
}: Props) {
  return (
    <button
      className={clsx(
        "pressable display relative inline-flex items-center justify-center gap-2 select-none",
        "text-[0.72em] leading-none tracking-wide",
        "disabled:opacity-40 disabled:pointer-events-none",
        sizes[size],
        full && "w-full",
        variant === "primary" && "card-accent",
        variant === "glass" && "glass text-ink hover:bg-glass-strong",
        variant === "ghost" && "text-ink-dim hover:text-ink hover:tint border-3 border-transparent",
        variant === "danger" && "glass text-bad hover:bg-bad hover:text-void",
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
