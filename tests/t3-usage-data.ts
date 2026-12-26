export const CHECKED_AT = "2026-12-25T18:24:00Z";
export const RESETS_AT = "2026-12-27T06:00:00Z";
export const ACCOUNT_TEXT = [
  "owner@example.invalid",
  "PrivatePlan",
  "workspace-123",
  "account-456",
  "credit-secret",
  "private-window-id",
  "Linked account source",
];

const native = {
  id: "account-456",
  driver: "codex",
  displayName: "Codex routing",
  email: "owner@example.invalid",
  plan: "PrivatePlan",
  workspaceId: "workspace-123",
  sourceLabel: null,
  limits: {
    checkedAt: CHECKED_AT,
    windows: [
      {
        id: "private-window-id",
        kind: "weekly",
        label: "Weekly",
        usedPercent: 27.25,
        remainingPercent: 73,
        resetsAt: RESETS_AT,
        windowDurationMins: 10080,
      },
    ],
    resetCredits: { availableCount: 0, nextCreditId: "credit-secret" },
  },
};

export const USAGE_REPORT = {
  cached: true,
  readAt: "2026-12-26T02:00:00Z",
  accounts: [
    native,
    {
      ...native,
      driver: "claudeAgent",
      displayName: "owner@example.invalid",
      limits: {
        checkedAt: CHECKED_AT,
        windows: [
          { kind: "session", label: "workspace-123 limit", usedPercent: 100 },
        ],
      },
    },
    { ...native, sourceLabel: "Linked account source" },
  ],
  quotaSources: [{ id: "workspace-123" }],
  notices: ["owner@example.invalid"],
};

export const PROJECTED_USAGE = {
  providers: [
    {
      provider: "codex",
      instanceLabel: "Codex routing",
      checkedAt: CHECKED_AT,
      resetCredits: 0,
      windows: [
        {
          kind: "weekly",
          label: "Weekly",
          remainingPercent: 72.75,
          resetsAt: RESETS_AT,
          windowDurationMins: 10080,
        },
      ],
    },
    {
      provider: "claudeAgent",
      checkedAt: CHECKED_AT,
      windows: [{ kind: "session", remainingPercent: 0 }],
    },
  ],
};
