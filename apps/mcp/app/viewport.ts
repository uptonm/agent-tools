import type { Viewport } from "next";

export const statusBarStyle = "black-translucent";
export const themeColors = [
  { media: "(prefers-color-scheme: light)", color: "#f9f9fa" },
  { media: "(prefers-color-scheme: dark)", color: "#121213" },
];

// Safari reads literal colors before the styles are available.
export const pageViewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: themeColors,
  colorScheme: "light dark",
} satisfies Viewport;
