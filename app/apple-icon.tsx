import { ImageResponse } from "next/og";

// The home-screen icon (iPhone, iPad): the same mark as app/icon.svg, as a PNG.
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "linear-gradient(135deg, #3b82f6, #1d4ed8)" }}>
        <svg width="180" height="180" viewBox="0 0 64 64">
          <path d="M17 33.5 27.5 44 47 21.5" fill="none" stroke="#fff" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="50" cy="50" r="6" fill="#fbbf24" stroke="#1d4ed8" strokeWidth="2.5" />
        </svg>
      </div>
    ),
    size,
  );
}
