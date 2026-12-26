import type { Call } from "../../../../../apps/mcp/app/(modules)/activity/call-row";

export const tools = {
  github_create_pr: {
    service: "GitHub",
    logo: "github",
    effect: "write",
    deed: "open a pull request",
    past: "opened a pull request",
  },
  linear_list_issues: {
    service: "Linear",
    logo: "linear",
    effect: "read",
    deed: "list Linear issues",
    past: "listed Linear issues",
  },
  vercel_redeploy: {
    service: "Vercel",
    logo: "vercel",
    effect: "write",
    deed: "deploy a Vercel preview again",
    past: "deployed a Vercel preview again",
  },
  github_list_prs: {
    service: "GitHub",
    logo: "github",
    effect: "read",
    deed: "list pull requests",
    past: "listed pull requests",
  },
  spotify_pause: {
    service: "Spotify",
    logo: "spotify",
    effect: "write",
    deed: "pause Spotify",
    past: "paused Spotify",
  },
  google_gmail_send_message: {
    service: "Google",
    logo: "google",
    effect: "write",
    deed: "send an email",
    past: "sent an email",
  },
} as const;

export interface SampleCall extends Call {
  tool: keyof typeof tools;
  ago: string;
  answerReceived?: boolean;
  answeredBy?: string;
  target?: string;
  related?: string;
}

const defaults = {
  machine: null,
  agent: "Atlas",
  agentReturnsTo: "https://atlas.example",
  via: "mcp",
  input: {},
  errorCode: null,
  errorMessage: null,
  approvalId: null,
  approval: null,
  durationMs: 430,
} satisfies Partial<Call>;

function call(
  id: string,
  tool: SampleCall["tool"],
  minutesAgo: number,
  fields: Partial<SampleCall> = {},
): SampleCall {
  const createdAt = new Date(Date.UTC(2026, 11, 26, 9) - minutesAgo * 60_000);
  const ago =
    minutesAgo < 60 ? `${minutesAgo} min ago` : `${minutesAgo / 60}h ago`;
  return { ...defaults, ...fields, id, tool, createdAt, ago };
}

const machine = {
  via: "cli",
  agent: null,
  agentReturnsTo: null,
  machine: "Studio Mac",
} satisfies Partial<Call>;

export const days = [
  {
    label: "Today",
    calls: [
      call("pr", "github_create_pr", 3, {
        input: {
          repo: "example/agent-tools",
          head: "connector-setup",
          title: "Refresh connector setup notes",
        },
        target: "example/agent-tools",
        errorCode: "approval_required",
        approvalId: "sample-approval",
        approval: "waiting",
      }),
      call("denied-deploy", "vercel_redeploy", 7, {
        agent: "Hermes",
        agentReturnsTo: "https://hermes.example",
        input: { deployment: "agent-tools-preview.example" },
        errorCode: "approval_required",
        target: "Agent Tools preview",
        approvalId: "sample-denied",
        approval: "denied",
        answerReceived: true,
      }),
      call("approved-deploy", "vercel_redeploy", 8, {
        input: { deployment: "agent-tools-preview.example" },
        target: "Agent Tools preview",
        approvalId: "sample-approved",
        approval: "done",
        durationMs: 1800,
      }),
      call("pulls", "github_list_prs", 9, {
        ...machine,
        durationMs: 190,
      }),
      call("issues", "linear_list_issues", 12),
      call("deploy", "vercel_redeploy", 18, {
        agent: "Hermes",
        agentReturnsTo: "https://hermes.example",
        input: {
          deployment: "agent-tools-preview.example",
        },
        errorCode: "unfinished",
        errorMessage:
          "It’s still running, or its end was never saved. It may have changed something.",
      }),
      call("pause", "spotify_pause", 32, {
        ...machine,
        durationMs: 210,
      }),
      call("mail", "google_gmail_send_message", 48, {
        input: {
          to: "team@example.com",
          subject: "(24 characters)",
          body: "(416 characters)",
        },
        approvalId: "sample-approved-mail",
        answeredBy: "Akira for Mike",
        answerReceived: true,
        related: "mail-request",
        approval: "done",
        errorCode: "unauthorized",
        errorMessage:
          "Gmail signed you out. Reconnect it on the Connectors page to send email again.",
      }),
      call("mail-request", "google_gmail_send_message", 49, {
        approvalId: "sample-approved-mail",
        approval: "done",
        errorCode: "approval_required",
        answeredBy: "Akira for Mike",
        answerReceived: true,
        related: "mail",
        input: {
          to: "team@example.com",
          subject: "(24 characters)",
          body: "(416 characters)",
        },
      }),
      call("review-pulls", "github_list_prs", 52, {
        target: "example/design-kit",
        durationMs: 340,
      }),
      call("planning-issues", "linear_list_issues", 56, {
        agent: "Hermes",
        agentReturnsTo: "https://hermes.example",
        target: "Design project",
        durationMs: 620,
      }),
      call("preview-build", "vercel_redeploy", 60, {
        target: "Docs preview",
        input: { deployment: "docs-preview.example" },
        durationMs: 2900,
      }),
      call("studio-pause", "spotify_pause", 120, {
        ...machine,
        durationMs: 180,
      }),
      call("release-pulls", "github_list_prs", 180, {
        ...machine,
        target: "example/agent-tools",
        durationMs: 240,
      }),
    ],
  },
  {
    label: "Yesterday",
    calls: [
      call("older-pulls", "github_list_prs", 19 * 60, {
        ...machine,
        durationMs: 310,
      }),
      call("older-issues", "linear_list_issues", 20 * 60, {
        target: "Release project",
        durationMs: 440,
      }),
      call("older-build", "vercel_redeploy", 21 * 60, {
        target: "Docs preview",
        input: { deployment: "docs-preview.example" },
        durationMs: 2400,
      }),
      call("older-pause", "spotify_pause", 22 * 60, {
        ...machine,
        durationMs: 190,
      }),
      call("older-design-pulls", "github_list_prs", 23 * 60, {
        target: "example/design-kit",
        durationMs: 310,
      }),
      call("older-planning", "linear_list_issues", 24 * 60, {
        agent: "Hermes",
        agentReturnsTo: "https://hermes.example",
        durationMs: 410,
      }),
      call("triage", "linear_list_issues", 25 * 60, {
        target: "Support queue",
        durationMs: 490,
      }),
      call("older-release", "github_list_prs", 26 * 60, {
        target: "example/agent-tools",
        durationMs: 310,
      }),
      call("older-workspace", "linear_list_issues", 27 * 60, {
        target: "Workspace project",
        durationMs: 570,
      }),
      call("prior-preview", "vercel_redeploy", 28 * 60, {
        target: "Docs preview",
        input: { deployment: "docs-preview.example" },
        durationMs: 2300,
      }),
      call("prior-studio", "spotify_pause", 29 * 60, {
        ...machine,
        durationMs: 200,
      }),
      call("docs-pulls", "github_list_prs", 30 * 60, {
        target: "example/docs",
        durationMs: 320,
      }),
    ],
  },
];
