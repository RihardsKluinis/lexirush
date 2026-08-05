"use client";

import { motion } from "framer-motion";
import { Aurora } from "./ui/Aurora";
import { TabBar } from "./ui/TabBar";
import { clsx } from "@/lib/clsx";
import { ScriptToggle } from "./ScriptToggle";
import { useLexi } from "@/lib/store";
import { Language } from "@/lib/types";

/**
 * Standard chrome for core app screens: aurora backdrop, page fade/rise
 * transition, content column and the floating tab dock.
 */
export function AppShell({
  children,
  accentClass,
  tabs = true,
  wide = false,
  scriptLang,
}: {
  children: React.ReactNode;
  accentClass?: string;
  tabs?: boolean;
  wide?: boolean;
  scriptLang?: Language;
}) {
  const activeLang = useLexi((s) => s.profile.lastActiveLang);
  const toggleLang = scriptLang ?? activeLang;
  return (
    <div className={clsx("flex-1 flex flex-col", accentClass)}>
      <Aurora />
      <motion.main
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
        className={clsx(
          "mx-auto w-full flex-1 px-5 pt-[calc(20px+env(safe-area-inset-top))]",
          wide ? "max-w-4xl" : "max-w-xl",
          tabs ? "pb-dock" : "pb-10"
        )}
      >
        {scriptLang && toggleLang !== "fr" && (
          <div className="mb-4 flex justify-end">
            <ScriptToggle lang={toggleLang} size="sm" />
          </div>
        )}
        {children}
      </motion.main>
      {tabs && <TabBar />}
    </div>
  );
}
