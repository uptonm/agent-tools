export const agents = {
  akira: { name: "Akira", provider: "Muse", icon: "activity" },
  claude: {
    name: "Claude reviewer",
    provider: "Claude",
    logo: "claude",
    model: "Sonnet",
  },
  codex: {
    name: "Codex worker",
    provider: "Codex",
    logo: "codex",
    model: "GPT-6.2 Sol",
  },
  grok: {
    name: "Grok worker",
    provider: "Grok Build",
    logo: "grok-build",
    model: "Opus",
  },
  queue: { name: "Build queue", provider: "Agent Tools", icon: "checklist" },
} as const;

export const connectors = {
  github: { name: "GitHub", logo: "github" },
  linear: { name: "Linear", logo: "linear" },
  vercel: { name: "Vercel", logo: "vercel" },
  cloudflare: { name: "Cloudflare", logo: "cloudflare" },
  google: { name: "Google", logo: "google" },
  queue: { name: "Tasks", icon: "checklist" },
} as const;

export type Agent = keyof typeof agents;
export type Connector = keyof typeof connectors;
export type Status =
  "ok" | "asked" | "denied" | "failed" | "running" | "unknown";

export interface Call {
  id: string;
  ago: number;
  agent: Agent;
  connector: Connector;
  task: string;
  title: string;
  tool: string;
  target: string;
  source: "MCP" | "CLI";
  mode: "Ask" | "Allow";
  write: boolean;
  state: Status;
  answeredBy?: string;
  ms?: number;
  burst?: string;
  inputs?: [string, string][];
  result?: string;
  error?: string;
  next?: { title: string; href: string };
}

export const now = new Date("2026-12-26T05:27:00Z");
export const stamp = (ago: number) => new Date(now.getTime() - ago * 60_000);
export const taskHref = (task: string) =>
  `https://linear.app/uptonm/issue/${task}`;

function call(
  id: string,
  ago: number,
  agent: Agent,
  connector: Connector,
  task: string,
  tool: string,
  title: string,
  target: string,
  extra: Partial<Call> = {},
): Call {
  return {
    id,
    ago,
    agent,
    connector,
    task,
    tool,
    title,
    target,
    source: "MCP",
    mode: "Allow",
    write: false,
    state: "ok",
    ms: 360,
    ...extra,
  };
}

const approved = {
  mode: "Ask",
  write: true,
  answeredBy: "Akira for Mike",
} as const;

export const calls: Call[] = [
  call(
    "promote",
    1,
    "akira",
    "vercel",
    "UPT-350",
    "vercel_promote_deployment",
    "Promote the reviewed Tasks build",
    "Agent Tools · Production",
    {
      mode: "Ask",
      write: true,
      state: "asked",
      ms: undefined,
      inputs: [
        ["Project", "agent-tools"],
        ["Environment", "Production"],
        ["Deployment", "Tasks B review build"],
      ],
    },
  ),
  call(
    "merge",
    3,
    "akira",
    "github",
    "UPT-347",
    "github_merge_pr",
    "Merge the queue reviewer selection change",
    "uptonm/agent-tools · Queue routing",
    {
      ...approved,
      state: "failed",
      ms: 2180,
      inputs: [
        ["Repository", "uptonm/agent-tools"],
        ["Head", "queue-cross-family-review"],
        ["Base", "main"],
        ["Merge method", "Squash"],
      ],
      error:
        "GitHub refused the merge because the required browser checks were still pending. The branch and pull request are unchanged.",
      result: "HTTP 405 · Required status check pending",
      next: { title: "Find the browser check", href: "/?q=browser+checks" },
    },
  ),
  call(
    "start-review",
    5,
    "queue",
    "queue",
    "UPT-347",
    "tasks_ask_to_start",
    "Pick a cross-family reviewer",
    "Queue · Review",
    {
      write: true,
      ms: 880,
      result: "Claude assigned to review the Codex builder’s change.",
    },
  ),
  ...Array.from({ length: 14 }, (_, index) =>
    call(
      `routing-read-${index + 1}`,
      6 + Math.floor((index * 12) / 13),
      "codex",
      "github",
      "UPT-347",
      "github_get_pr_checks",
      "Check queue routing CI",
      "uptonm/agent-tools",
      {
        burst: "routing-checks",
        ms: 210 + (index % 7) * 83,
        result:
          index < 5
            ? "Browser checks pending"
            : "Type check passed; browser checks pending",
      },
    ),
  ),
  call(
    "preview",
    8,
    "codex",
    "vercel",
    "UPT-352",
    "vercel_get_deployment",
    "Inspect the Activity review build",
    "Agent Tools · Preview",
    { ms: 710, result: "Deployment ready." },
  ),
  call(
    "status",
    9,
    "akira",
    "linear",
    "UPT-352",
    "linear_update_issue",
    "Record the Activity review decision",
    "Agent Tools · Design",
    { ...approved, ms: 580, result: "Issue updated with review feedback." },
  ),
  call(
    "dns",
    10,
    "grok",
    "cloudflare",
    "UPT-350",
    "cloudflare_list_dns_records",
    "Check the preview hostname",
    "Agent Tools zone",
    { ms: 490, source: "CLI", result: "Preview CNAME points to Vercel." },
  ),
  call(
    "mail",
    11,
    "akira",
    "google",
    "UPT-350",
    "google_gmail_send_message",
    "Send the build review notice",
    "Gmail",
    {
      ...approved,
      state: "denied",
      ms: undefined,
      inputs: [
        ["Recipients", "Private"],
        ["Subject and body", "Private"],
      ],
      result: "The notice was held for the review thread. No email was sent.",
    },
  ),
  call(
    "running",
    13,
    "queue",
    "queue",
    "UPT-344",
    "tasks_ask_to_start",
    "Start the Specs reviewer",
    "Queue · Specs",
    {
      write: true,
      state: "running",
      ms: undefined,
      result:
        "The queue accepted the request; reviewer startup is still in progress.",
    },
  ),
  call(
    "release-dns",
    16,
    "grok",
    "cloudflare",
    "UPT-350",
    "cloudflare_update_dns_record",
    "Update the review alias",
    "Agent Tools zone",
    {
      ...approved,
      state: "unknown",
      ms: undefined,
      result:
        "The connection closed before Cloudflare returned a result. Check the record before retrying.",
      next: { title: "Find the DNS check", href: "/?q=preview+hostname" },
    },
  ),
  call(
    "reviews",
    19,
    "claude",
    "github",
    "UPT-347",
    "github_list_pr_reviews",
    "Read the queue routing review",
    "uptonm/agent-tools",
    { ms: 420 },
  ),
  call(
    "spec",
    22,
    "claude",
    "linear",
    "UPT-344",
    "linear_get_issue",
    "Read the Specs truth-model brief",
    "Agent Tools · Specs",
    { ms: 310 },
  ),
  call(
    "build-check",
    24,
    "codex",
    "github",
    "UPT-347",
    "github_get_pr_checks",
    "Read the browser checks",
    "uptonm/agent-tools",
    { ms: 330, result: "Browser checks queued." },
  ),
  call(
    "report",
    26,
    "codex",
    "queue",
    "UPT-350",
    "tasks_report",
    "Report Tasks B ready for review",
    "Queue · Tasks",
    { write: true, ms: 970 },
  ),
  call(
    "merge-tasks",
    31,
    "akira",
    "github",
    "UPT-350",
    "github_merge_pr",
    "Merge the approved Tasks B change",
    "uptonm/agent-tools",
    { ...approved, ms: 1620, result: "Merged into main." },
  ),
  call(
    "deployments",
    42,
    "claude",
    "vercel",
    "UPT-350",
    "vercel_list_deployments",
    "Find the Tasks review deployment",
    "Agent Tools · Preview",
    { ms: 430 },
  ),
  call(
    "approvals",
    59,
    "akira",
    "linear",
    "UPT-352",
    "linear_list_issues",
    "Check the design review queue",
    "Agent Tools · Design",
    { ms: 390 },
  ),
  call(
    "queue",
    71,
    "queue",
    "queue",
    "UPT-347",
    "tasks_list_tasks",
    "Read tasks eligible for review",
    "Queue · Ready",
    { ms: 180 },
  ),
  call(
    "branch",
    83,
    "codex",
    "github",
    "UPT-344",
    "github_list_pr_files",
    "Compare the Specs wording changes",
    "uptonm/agent-tools",
    { ms: 540 },
  ),
  call(
    "proposal",
    112,
    "claude",
    "linear",
    "UPT-344",
    "linear_list_issue_history",
    "Trace changes to the Specs brief",
    "Agent Tools · Specs",
    { ms: 440 },
  ),
  call(
    "pages",
    128,
    "grok",
    "cloudflare",
    "UPT-352",
    "cloudflare_list_pages_deployments",
    "Find the review-site deploy",
    "Cloudflare Pages",
    { ms: 620 },
  ),
  call(
    "files",
    167,
    "codex",
    "github",
    "UPT-350",
    "github_get_pr_diff",
    "Review the Tasks responsive layout diff",
    "uptonm/agent-tools",
    { ms: 810 },
  ),
].sort((a, b) => a.ago - b.ago);

export const stateLabels: Record<Status, string> = {
  ok: "Completed",
  asked: "Needs approval",
  denied: "Denied",
  failed: "Failed",
  running: "Running",
  unknown: "No end yet",
};
export const tabs = [
  { id: "all", label: "All" },
  { id: "writes", label: "Writes" },
  { id: "approvals", label: "Approvals" },
  { id: "failures", label: "Failures" },
  { id: "running", label: "Running" },
] as const;

export function matches(call: Call, tab: string) {
  switch (tab) {
    case "writes":
      return call.write;
    case "approvals":
      return call.mode === "Ask";
    case "failures":
      return call.state === "failed";
    case "running":
      return call.state === "running" || call.state === "unknown";
    default:
      return true;
  }
}

export const duration = (ms: number) =>
  ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
