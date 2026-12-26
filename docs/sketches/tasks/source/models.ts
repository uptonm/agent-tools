/** The pools that build and review, as the settings start them. All of it is made up. */

const CLAUDE = ["low", "medium", "high", "xhigh", "max", "ultrathink"];
const CODEX = ["low", "medium", "high", "xhigh", "max", "ultra"];

/** Which models each provider has, and what each calls its effort. */
export const PROVIDERS: Record<string, Record<string, string[]>> = {
  Claude: {
    "Claude Haiku 5.5": CLAUDE,
    "Claude Sonnet 5.6": CLAUDE,
    "Claude Opus 5.6": CLAUDE,
    "Claude Fable 5.2": CLAUDE,
  },
  Codex: { "GPT-6.2 Sol": CODEX, "GPT-6.3 Astra": CODEX },
  "Grok Build": {
    "Grok 4.7": ["low", "medium", "high", "xhigh"],
    "Claude Opus 5.6": ["low", "medium", "high", "xhigh", "max"],
  },
  Antigravity: { "Gemini Neon": ["low", "medium", "high"] },
};

export interface Window {
  label: string;
  /** How much of it is used, in percent. */
  used: number;
  /** How much of its time has passed: even spending would be here. */
  passed: number;
  resets: string;
}

/** Each provider's usage, in the windows that T3 Code shows it in. */
export const USAGE: Record<string, { credits?: string; windows: Window[] }> = {
  Claude: {
    credits: "1 reset banked",
    windows: [
      { label: "5 hour", used: 62, passed: 57, resets: "in 2h 10m" },
      { label: "Week", used: 48, passed: 55, resets: "Tue 9 AM" },
      { label: "Fable", used: 31, passed: 55, resets: "Tue 9 AM" },
    ],
  },
  Codex: {
    credits: "2 resets banked",
    windows: [
      { label: "5 hour", used: 29, passed: 40, resets: "in 3h 0m" },
      { label: "Week", used: 44, passed: 41, resets: "Thu 4 PM" },
    ],
  },
  "Grok Build": {
    windows: [{ label: "Month", used: 16, passed: 81, resets: "Jan 1" }],
  },
  Antigravity: {
    windows: [{ label: "Day", used: 8, passed: 62, resets: "in 9h 5m" }],
  },
};

export interface Choice {
  key: number;
  provider: string;
  model: string;
  effort: string;
}

let key = 0;
const pick = (provider: string, model: string, effort: string): Choice => ({
  key: ++key,
  provider,
  model,
  effort,
});
const haiku = "Claude Haiku 5.5";
const sonnet = "Claude Sonnet 5.6";
const opus = "Claude Opus 5.6";
const fable = "Claude Fable 5.2";

export const BUILDERS = {
  Light: [
    pick("Claude", haiku, "low"),
    pick("Grok Build", "Grok 4.7", "low"),
    pick("Antigravity", "Gemini Neon", "low"),
    pick("Claude", sonnet, "low"),
  ],
  Standard: [
    pick("Claude", sonnet, "medium"),
    pick("Codex", "GPT-6.2 Sol", "medium"),
    pick("Grok Build", "Grok 4.7", "medium"),
    pick("Antigravity", "Gemini Neon", "medium"),
  ],
  Hard: [
    pick("Claude", opus, "medium"),
    pick("Codex", "GPT-6.3 Astra", "medium"),
    pick("Claude", fable, "medium"),
    pick("Antigravity", "Gemini Neon", "high"),
  ],
};

export const REVIEWERS = {
  Routine: [
    pick("Claude", sonnet, "medium"),
    pick("Codex", "GPT-6.2 Sol", "medium"),
    pick("Antigravity", "Gemini Neon", "medium"),
    pick("Grok Build", "Grok 4.7", "medium"),
  ],
  Sensitive: [
    pick("Claude", opus, "high"),
    pick("Codex", "GPT-6.3 Astra", "high"),
    pick("Claude", fable, "high"),
  ],
};

export type Difficulty = keyof typeof BUILDERS;
