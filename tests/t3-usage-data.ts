export const CHECKED_AT = "2026-12-25T18:24:00Z";
export const RESETS_AT = "2026-12-27T06:00:00Z";
export const WORKSPACE_LABEL = "workspace-123 limit";
export const ACCOUNT_TEXT = [
  "owner@example.invalid",
  "PrivatePlan",
  "workspace-123",
  "account-456",
  "private-window-id",
  "Linked account source",
];

const native = {
  id: "account-456",
  driver: "codex",
  displayName: "Instance 1",
  email: "owner@example.invalid",
  plan: "PrivatePlan",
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
    resetCredits: { availableCount: 0 },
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
      displayName: WORKSPACE_LABEL,
      limits: {
        checkedAt: CHECKED_AT,
        windows: [
          {
            id: "private-window-id",
            kind: "session",
            label: WORKSPACE_LABEL,
            usedPercent: 100,
            remainingPercent: 0,
          },
        ],
      },
    },
    { ...native, sourceLabel: "Linked account source" },
  ],
  quotaSources: [
    {
      id: "workspace-123",
      label: "Linked account source",
      checkedAt: CHECKED_AT,
    },
  ],
  notices: ["owner@example.invalid"],
};

export const PROJECTED_USAGE = {
  providers: [
    {
      provider: "codex",
      instanceLabel: "Instance 1",
      checkedAt: CHECKED_AT,
      resetCredits: 0,
      windows: [
        {
          kind: "weekly",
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
