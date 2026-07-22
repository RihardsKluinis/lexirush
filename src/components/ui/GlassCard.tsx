import { clsx } from "@/lib/clsx";

type Props = React.HTMLAttributes<HTMLDivElement> & {
  /** pastel language-accent fill instead of cream */
  bright?: boolean;
  /** solid vermillion card */
  accent?: boolean;
  /** hard offset sticker shadow */
  glow?: boolean;
  /** explicit retro block fill */
  block?: "pink" | "yellow" | "blue" | "coral" | "lilac" | "mint";
};

export function GlassCard({ bright, accent, glow, block, className, children, ...rest }: Props) {
  return (
    <div
      className={clsx(
        "rounded-[26px] border-[1.5px] border-glass-border",
        accent ? "card-accent" : bright ? "glass-bright" : block ? `block-${block}` : "bg-glass",
        glow && "edge-glow",
        className
      )}
      {...rest}
    >
      {children}
    </div>
  );
}
