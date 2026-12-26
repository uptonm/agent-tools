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
  xAI: {
    "Grok 4.7": ["low", "medium", "high", "xhigh"],
    "Claude Opus 5.6": ["low", "medium", "high", "xhigh", "max"],
  },
  Antigravity: { "Gemini Neon": ["low", "medium", "high"] },
};

/** How much of each provider's usage is left, in percent. */
export const HEADROOM = { Claude: 38, Codex: 71, xAI: 84, Antigravity: 92 };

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
    pick("xAI", "Grok 4.7", "low"),
    pick("Antigravity", "Gemini Neon", "low"),
    pick("Claude", sonnet, "low"),
  ],
  Standard: [
    pick("Claude", sonnet, "medium"),
    pick("Codex", "GPT-6.2 Sol", "medium"),
    pick("xAI", "Grok 4.7", "medium"),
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
    pick("xAI", "Grok 4.7", "medium"),
  ],
  Sensitive: [
    pick("Claude", opus, "high"),
    pick("Codex", "GPT-6.3 Astra", "high"),
    pick("Claude", fable, "high"),
  ],
};

export type Difficulty = keyof typeof BUILDERS;
