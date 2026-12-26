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
        errorCode: "approval_required",
        approvalId: "sample-approval",
        approval: "waiting",
      }),
      call("denied-deploy", "vercel_redeploy", 7, {
        agent: "Hermes",
        agentReturnsTo: "https://hermes.example",
        input: { deployment: "agent-tools-preview.example" },
        errorCode: "approval_required",
        approvalId: "sample-denied",
        approval: "denied",
        answerReceived: true,
      }),
      call("approved-deploy", "vercel_redeploy", 8, {
        input: { deployment: "agent-tools-preview.example" },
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
        approval: "done",
        errorCode: "unauthorized",
        errorMessage:
          "Gmail signed you out. Reconnect it on the Connectors page to send email again.",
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
    ],
  },
];
