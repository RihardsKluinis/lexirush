import type { Metadata, Viewport } from "next";
import { Press_Start_2P, VT323, DotGothic16 } from "next/font/google";
import "./globals.css";
import { AppProviders } from "@/components/AppProviders";

const display = Press_Start_2P({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
});

const body = VT323({
  variable: "--font-body",
  subsets: ["latin"],
  weight: "400",
});

const pixelJa = DotGothic16({
  variable: "--font-pixel-ja",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: {
    default: "LexiRush — learn languages at game speed",
    template: "%s · LexiRush",
  },
  description:
    "A cinematic, game-fused way to learn French, Japanese and Mandarin. Curated vocabulary, adaptive reviews, and arcade mini-games.",
  applicationName: "LexiRush",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "LexiRush",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#150d28",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${display.variable} ${body.variable} ${pixelJa.variable} h-full`}
    >
      <body className="min-h-full flex flex-col">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
