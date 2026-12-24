import localFont from "next/font/local";

/** Served by the app itself. The licenses are next to the files. tokens.css uses the variables. */
const inter = localFont({
  src: "./fonts/InterVariable-latin.woff2",
  weight: "100 900",
  variable: "--font-inter",
});

const jetbrainsMono = localFont({
  src: "./fonts/JetBrainsMono-latin.woff2",
  weight: "100 800",
  variable: "--font-jetbrains-mono",
  // Only in a few places, so it can wait.
  preload: false,
});

export const fontVariables = `${inter.variable} ${jetbrainsMono.variable}`;
