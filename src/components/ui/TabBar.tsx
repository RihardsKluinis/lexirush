"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { clsx } from "@/lib/clsx";

const tabs = [
  { href: "/home", label: "Home", icon: HomeIcon },
  { href: "/levels", label: "Map", icon: MapIcon },
  { href: "/collection", label: "Shelf", icon: ShelfIcon },
  { href: "/games", label: "Games", icon: GameIcon },
  { href: "/profile", label: "Profile", icon: UserIcon },
];

/** Floating cream dock with vermillion outline — primary navigation. */
export function TabBar() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary"
      className="fixed bottom-0 left-0 right-0 z-50 flex justify-center px-4 pb-[calc(14px+env(safe-area-inset-bottom))]"
    >
      <div className="glass flex items-center gap-1 p-1.5">
        {tabs.map((tab) => {
          const active =
            pathname.startsWith(tab.href) ||
            (tab.href === "/home" && (pathname.startsWith("/learn") || pathname.startsWith("/review")));
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={clsx(
                "pressable relative flex flex-col items-center justify-center gap-0.5 rounded-full px-4 py-2.5 min-w-[60px]",
                active ? "text-void" : "text-ink-faint hover:text-ink-dim"
              )}
            >
              {active && (
                <motion.span
                  layoutId="tab-pill"
                  className="absolute inset-0 rounded-full card-accent"
                  transition={{ type: "spring", stiffness: 400, damping: 32 }}
                />
              )}
              <span className="relative z-10">
                <Icon />
              </span>
              <span className="display relative z-10 text-[8px] tracking-wide">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function MapIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z" />
      <path d="M9 4v14m6-12v14" />
    </svg>
  );
}
function HomeIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V21h14V9.5" />
    </svg>
  );
}
function ShelfIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 4h18M3 12h18M3 20h18" />
      <path d="M6 8V4m6 4V4m-3 12v-4m6 4v-4" />
    </svg>
  );
}
function GameIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.5" y="7" width="19" height="11" rx="5" />
      <path d="M7.5 11v3M6 12.5h3" />
      <circle cx="16" cy="11.5" r="0.6" fill="currentColor" />
      <circle cx="18.2" cy="13.5" r="0.6" fill="currentColor" />
    </svg>
  );
}
function UserIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
    </svg>
  );
}
