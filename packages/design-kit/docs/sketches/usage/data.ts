export const providers = {
  codex: { name: "Codex", mark: "codex-color", color: "var(--accent)" },
  claude: {
    name: "Claude Code",
    mark: "claudecode-color",
    color: "var(--orange)",
  },
  cursor: { name: "Cursor", mark: "cursor", color: "var(--violet)" },
  grok: { name: "Grok Build", mark: "grok", color: "var(--teal)" },
  opencode: { name: "OpenCode", mark: "opencode", color: "var(--text-muted)" },
  antigravity: {
    name: "Antigravity",
    mark: "antigravity-color",
    color: "var(--text-muted)",
  },
};

export type Provider = keyof typeof providers;
export const connected = ["codex", "claude", "cursor", "grok"] as const;
export const disconnected = ["opencode", "antigravity"] as const;
type Connected = (typeof connected)[number];

export const machines = {
  codex: ["Build VM"],
  claude: ["Build VM"],
  cursor: ["Workstation", "Notebook"],
  grok: ["Build VM"],
} satisfies Record<Connected, string[]>;

export const plans = [
  {
    provider: "claude",
    banked: "1 banked reset",
    windows: [
      { label: "5-hour", used: 48, pace: 80, reset: "Today, 1:08 AM" },
      { label: "Weekly", used: 92, pace: 57, reset: "Dec 29, 12:08 AM" },
    ],
  },
  {
    provider: "codex",
    banked: "2 banked resets",
    windows: [
      { label: "5-hour", used: 36, pace: 60, reset: "Today, 2:08 AM" },
      { label: "Weekly", used: 64, pace: 71, reset: "Dec 28, 12:08 AM" },
    ],
  },
  {
    provider: "cursor",
    windows: [
      { label: "Monthly", used: 41, pace: 57, reset: "Jan 8, 12:08 AM" },
    ],
  },
  {
    provider: "grok",
    banked: "3 reset credits",
    windows: [
      { label: "Weekly", used: 23, pace: 43, reset: "Dec 30, 12:08 AM" },
    ],
  },
] satisfies {
  provider: Connected;
  banked?: string;
  windows: { label: string; used: number; pace: number; reset: string }[];
}[];

const fixtures: {
  provider: Connected;
  name: string;
  cents: number;
  sessions: number;
  millions: number;
}[] = [
  {
    provider: "claude",
    name: "claude-opus-5-5",
    cents: 226894,
    sessions: 236,
    millions: 2050,
  },
  {
    provider: "codex",
    name: "gpt-6-astra",
    cents: 147642,
    sessions: 180,
    millions: 1830,
  },
  {
    provider: "codex",
    name: "gpt-6-sol",
    cents: 114038,
    sessions: 264,
    millions: 1550,
  },
  {
    provider: "claude",
    name: "claude-sonnet-5-6",
    cents: 39956,
    sessions: 174,
    millions: 690,
  },
  {
    provider: "cursor",
    name: "claude-opus-5-5",
    cents: 32150,
    sessions: 110,
    millions: 295,
  },
  {
    provider: "codex",
    name: "gpt-6-mini",
    cents: 18583,
    sessions: 102,
    millions: 640,
  },
  {
    provider: "cursor",
    name: "composer-2",
    cents: 17538,
    sessions: 133,
    millions: 365,
  },
  {
    provider: "grok",
    name: "claude-opus-5-5",
    cents: 13382,
    sessions: 39,
    millions: 115,
  },
  {
    provider: "grok",
    name: "grok-4.7",
    cents: 4444,
    sessions: 46,
    millions: 143,
  },
];

export const days = Array.from({ length: 30 }, (_, day) =>
  new Date(Date.UTC(2026, 10, 26 + day)).toISOString().slice(0, 10),
);

// Give each provider a distinct, repeatable daily profile. Cumulative rounding
// preserves the exact full-period fixture totals in the chart and tables.
const weights = {
  codex: [
    4, 5, 4, 3, 9, 12, 8, 10, 7, 4, 6, 11, 14, 10, 14, 8, 7, 11, 18, 15, 11, 10,
    13, 21, 16, 18, 12, 9, 13, 8,
  ],
  claude: [
    7, 5, 3, 3, 6, 10, 15, 8, 9, 6, 3, 9, 12, 18, 13, 9, 6, 15, 12, 17, 13, 7,
    9, 14, 21, 10, 13, 10, 7, 9,
  ],
  cursor: [
    2, 3, 4, 3, 4, 6, 5, 7, 4, 3, 2, 5, 3, 6, 7, 3, 4, 5, 5, 7, 4, 4, 3, 6, 8,
    10, 5, 4, 3, 4,
  ],
  grok: [
    0, 0, 0, 2, 3, 4, 2, 2, 1, 2, 2, 5, 3, 2, 4, 3, 2, 4, 6, 8, 6, 5, 4, 6, 8,
    9, 8, 5, 6, 7,
  ],
} satisfies Record<Connected, number[]>;

export type Totals = {
  cents: number;
  sessions: number;
  cached: number;
  uncached: number;
  output: number;
  saved: number;
};

export const add = (items: Totals[]) =>
  items.reduce(
    (sum, row) => ({
      cents: sum.cents + row.cents,
      sessions: sum.sessions + row.sessions,
      cached: sum.cached + row.cached,
      uncached: sum.uncached + row.uncached,
      output: sum.output + row.output,
      saved: sum.saved + row.saved,
    }),
    { cents: 0, sessions: 0, cached: 0, uncached: 0, output: 0, saved: 0 },
  );

export const processed = ({ cached, uncached, output }: Totals) =>
  cached + uncached + output;

export const models = fixtures.map(
  ({ provider, name, cents, sessions, millions }, modelIndex) => {
    const totals = weights[provider];
    const weight = totals.reduce((sum, value) => sum + value, 0);
    const tokenCount = millions * 1_000_000;
    const cacheRate = 0.75 + modelIndex * 0.012;
    let cumulative = 0;
    const byDay = days.map((day, index) => {
      const before = cumulative / weight;
      cumulative += totals[index] ?? 0;
      const after = cumulative / weight;
      const split = (amount: number) =>
        Math.round(amount * after) - Math.round(amount * before);
      return {
        day,
        provider,
        cents: split(cents),
        sessions: split(sessions),
        cached: split(Math.round(tokenCount * cacheRate)),
        uncached: split(Math.round(tokenCount * (0.99 - cacheRate))),
        output: split(Math.round(tokenCount * 0.01)),
        saved: split(Math.round(cents * (2.6 + modelIndex / 12))),
      };
    });
    return { id: `${provider}/${name}`, provider, name, byDay };
  },
);

export type Model = (typeof models)[number];
export type RecordDay = Model["byDay"][number];

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const whole = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const date = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
export const money = (cents: number) => dollars.format(cents / 100);
export const number = (value: number) => whole.format(value);
export const tokens = (value: number) => compact.format(value);
export const dateLabel = (day: string) => date.format(new Date(day));
export const share = (cents: number, total: number) =>
  total ? (cents / total) * 100 : 0;
