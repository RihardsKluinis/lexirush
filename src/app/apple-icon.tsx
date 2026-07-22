import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Apple touch icon rendered at build time (PNG required by iOS). */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #0b0c1a, #101230)",
        }}
      >
        <svg width="120" height="120" viewBox="0 0 512 512">
          <defs>
            <linearGradient id="b" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#7c5cff" />
              <stop offset="55%" stopColor="#3b82f6" />
              <stop offset="100%" stopColor="#f43f8e" />
            </linearGradient>
          </defs>
          <path d="M282 76 L152 286 h86 L230 436 L360 226 h-86 Z" fill="url(#b)" />
        </svg>
      </div>
    ),
    { ...size }
  );
}
