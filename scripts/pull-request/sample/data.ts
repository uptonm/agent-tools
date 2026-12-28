import { createHash, createHmac } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { seal } from "@agent-tools/internal";
import type { Pool } from "pg";
import type {
  UsageDays,
  UsageHistory,
} from "../../../packages/t3-code/usage-history";
import type { createClients } from "../../../tests/clients";
import { OWNER } from "../../../tests/fake-clerk";
import { idOf } from "../../../tests/fake-cloudflare-data";
import { ASKED_ABOUT } from "../../../tests/fake-google-servers";
import { spotifyId } from "../../../tests/fake-spotify";
import type { LocalStack } from "../../../tests/local-stack";
import { RULES_FIRST, RULES_NEWS, RULES_REPO } from "./rules";
import { SPEC_PUSHES } from "./specs";

/** What the site has in it when somebody has used it for a while. All of it is invented. */

export function samplePlanLimits(now: number) {
  const timestamp = (minutes: number) =>
    new Date(now + minutes * 60_000).toISOString();
  const window = (
    kind: string,
    usedPercent: number,
    resetsIn: number,
    windowDurationMins: number,
  ) => ({
    kind,
    usedPercent,
    resetsAt: timestamp(resetsIn),
    windowDurationMins,
  });
  const checkedAt = timestamp(-6);
  return {
    cached: true,
    providers: [
      {
        provider: "claude",
        instanceNumber: 1,
        checkedAt,
        resetCredits: 2,
        windows: [
          window("session", 53, 70, 300),
          window("weekly", 91, 2200, 10080),
        ],
      },
      {
        provider: "codex",
        instanceNumber: 2,
        checkedAt,
        windows: [
          window("session", 33, 120, 300),
          window("weekly", 68, 3550, 10080),
        ],
      },
      {
        provider: "cursor",
        instanceNumber: 3,
        checkedAt,
        windows: [window("monthly", 47, 19200, 43200)],
      },
      {
        provider: "grokBuild",
        instanceNumber: 4,
        checkedAt,
        resetCredits: 1,
        windows: [window("weekly", 25, 5350, 10080)],
      },
    ],
  };
}

/** Synthetic history for the sample site's Usage charts and tables. */
export function sampleUsageHistory(now: number, days: UsageDays): UsageHistory {
  const dayAt = (offset: number) =>
    new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
  const models = [
    ["codex", "gpt-example", 59],
    ["codex", "gpt-example-mini", 12],
    ["claude", "claude-opus-example", 65],
    ["claude", "claude-sonnet-example", 10],
    ["cursor", "composer-example", 15],
    ["cursor", "claude-opus-example", 9],
    ["grok", "grok-example", 4],
    ["grok", "claude-opus-example", 6],
  ] as const;
  const rows = Array.from({ length: days }, (_, index) => {
    const offset = index - days + 1;
    const activity =
      1 + 0.48 * Math.sin(offset) + 0.35 * Math.cos(offset * 0.43);
    return models.map(([provider, model, weight], modelIndex) => {
      const units = Math.round(
        weight * (activity + 0.2 * Math.sin(offset + modelIndex * 2)),
      );
      return {
        day: dayAt(offset),
        provider,
        model,
        costUsd: units * 1.12,
        records: units,
        unpricedRecords: Math.floor(units / 20),
        uncachedInputTokens: units * 218_000,
        cachedInputTokens: units * 850_000,
        cacheCreationTokens: units * 3_000,
        outputTokens: units * 9_000,
      };
    });
  }).flat();
  return {
    status: "fresh",
    snapshot: {
      days,
      sinceDay: dayAt(1 - days),
      untilDay: dayAt(0),
      readAt: new Date(now).toISOString(),
      cacheSavingsStatus: "complete",
      cacheSavingsUsd: rows.reduce(
        (total, row) => total + row.cachedInputTokens * 0.0000021,
        0,
      ),
      incompleteSources: 0,
      pendingAccess: 0,
      providers: [
        { provider: "codex", sessions: days * 18 },
        { provider: "claude", sessions: days * 14 },
        { provider: "cursor", sessions: days * 8 },
        { provider: "grok", sessions: days * 3 },
      ],
      rows,
    },
  };
}

export interface Place {
  /** The version that runs. */
  repo: string;
  database: Pool;
  clients: Awaited<ReturnType<typeof createClients>>;
  stack: LocalStack;
  /** Gets what this version has no table or column for. */
  unfit: Set<string>;
}

export const id = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

const LAPTOP = id(1);
const DESKTOP = id(2);
const OLD_LAPTOP = id(3);
export const ASSISTANT = id(11);
export const CODER = id(12);
export const NEWCOMER = id(14);
export const FORMER = id(15);
/** Agents that signed in from a machine, with `agent-tools agent add`. */
export const ON_SERVER = id(16);
const IN_CONTAINER = id(17);
const ON_LAPTOP = id(18);
export const OUT_OF_MACHINE = id(19);
/** A machine where nothing counts as the owner: their sign-in there counts as "Unnamed". */
const STUDIO = id(4);
export const UNNAMED = id(20);
const ON_STUDIO = id(21);

/** How long ago, in the app's own time. */
export const ago = (words: string) => ({ ago: words });
type Value = string | number | boolean | null | object | undefined;

/**
 * Adds rows. What this version's database has no table or column for is left
 * out, because it can't show it either.
 */
export async function insert(
  { database, unfit }: Pick<Place, "database" | "unfit">,
  table: string,
  rows: Record<string, Value>[],
) {
  const { rows: columns } = await database.query(
    "select column_name as name from information_schema.columns where table_schema = 'public' and table_name = $1",
    [table],
  );
  const known = new Set<string>(columns.map(({ name }) => name));
  if (known.size === 0) {
    unfit.add(table);
    return;
  }
  for (const row of rows) {
    for (const name of Object.keys(row)) {
      if (!known.has(name)) unfit.add(`${table}.${name}`);
    }
    const cells = Object.entries(row).filter(([name]) => known.has(name));
    const values: unknown[] = [];
    const places = cells.map(([, value]) => {
      const isAgo =
        typeof value === "object" && value !== null && "ago" in value;
      values.push(isAgo ? value.ago : value);
      const place = `$${values.length}`;
      return isAgo ? `now() - ${place}::interval` : place;
    });
    await database.query(
      `insert into ${table} (${cells.map(([name]) => name).join(", ")}) values (${places.join(", ")})`,
      values,
    );
  }
}

/** What each level gave, while there still were levels. */
export const COLUMNS = {
  off: { reads: "off", writes: "off" },
  read: { reads: "allow", writes: "off" },
  ask: { reads: "allow", writes: "ask" },
  allow: { reads: "allow", writes: "allow" },
};

type Level = keyof typeof COLUMNS;
type Levels = Partial<Record<string, Level>>;

/**
 * Each version divides its connectors in its own way, so its own list says for
 * what there's a setting. A version with levels has no table for the columns,
 * and one with columns still keeps the levels next to them.
 */
async function savePermissions(place: Place, agent: string, levels: Levels) {
  const { repo } = place;
  const { connectors } = await import(`${repo}/packages/catalog/index.ts`);
  const { partsOf } = await import(`${repo}/packages/internal/index.ts`);
  for (const connector of connectors) {
    const { service } = connector;
    const level = levels[service] ?? "off";
    await insert(place, "agent_levels", [{ agent_id: agent, service, level }]);
    for (const { id: part } of partsOf(connector)) {
      const own = { agent_id: agent, part, level: levels[part] ?? level };
      await insert(place, "agent_part_levels", [
        { ...own, service_level: level },
      ]);
      await insert(place, "agent_columns", [{ ...own, ...COLUMNS[own.level] }]);
    }
  }
}

const MACHINES = [
  {
    id: LAPTOP,
    name: "laptop",
    system: "darwin",
    created_at: ago("20 days"),
    last_seen_at: ago("6 hours 5 minutes"),
  },
  {
    id: DESKTOP,
    name: "desktop",
    system: "linux",
    created_at: ago("3 days 1 hour"),
  },
  {
    id: OLD_LAPTOP,
    name: "old-laptop",
    system: "darwin",
    created_at: ago("90 days"),
    last_seen_at: ago("60 days"),
    revoked_at: ago("40 days"),
  },
  {
    // Signed out as the owner's on the day that it began to count as Unnamed.
    id: STUDIO,
    name: "studio",
    system: "darwin",
    created_at: ago("30 days"),
    last_seen_at: ago("4 days 1 hour"),
    revoked_at: ago("4 days"),
  },
].map((each) => ({ ...each, user_id: OWNER, token_hash: each.name }));

const AGENTS = [
  {
    id: ASSISTANT,
    name: "Muse (Akira)",
    returns_to: "https://agent.meta.ai",
    approved_at: ago("12 days"),
    allowed_at: ago("2 days"),
    last_seen_at: ago("2 minutes 20 seconds"),
  },
  {
    id: CODER,
    name: "Claude · desktop app",
    returns_to: "https://claude.ai",
    approved_at: ago("9 days"),
    allowed_at: ago("9 days"),
    last_seen_at: ago("1 hour 5 minutes"),
  },
  {
    id: NEWCOMER,
    name: "Claude · web browser",
    returns_to: "https://claude.ai",
    approved_at: ago("4 minutes 20 seconds"),
  },
  {
    id: FORMER,
    name: "Claude · laptop browser",
    returns_to: "https://claude.ai",
    approved_at: ago("30 days"),
    allowed_at: ago("30 days"),
    last_seen_at: ago("5 days"),
    disconnected_at: ago("4 days 1 hour"),
  },
].map((each) => ({ ...each, user_id: OWNER, client_id: `client-${each.id}` }));

/**
 * Agents on machines. Two on the server are apart from the owner and from each
 * other. The one on the laptop found the owner's sign-in there. And one that
 * the owner disconnected, whose sign-in went with it.
 */
const ON_MACHINES = [
  {
    id: ON_SERVER,
    name: "claude-code",
    machine: "little-server",
    runs_as: "claude",
    allowed_at: ago("6 days"),
    last_seen_at: ago("12 minutes 20 seconds"),
  },
  {
    id: IN_CONTAINER,
    name: "t3-code",
    machine: "little-server",
    runs_as: "t3code",
    in_container: true,
    allowed_at: ago("5 days"),
    last_seen_at: ago("3 hours"),
  },
  {
    id: ON_LAPTOP,
    name: "codex",
    machine: "laptop",
    runs_as: "mike",
    read_machine_ids: [LAPTOP],
    allowed_at: ago("2 days"),
  },
  {
    // Runs as the owner's own user on a machine where nothing counts as them, so it can read what Unnamed has.
    id: ON_STUDIO,
    name: "claude-code",
    machine: "studio",
    runs_as: "mike",
    system: "darwin",
    read_machine_ids: [STUDIO],
    allowed_at: ago("3 days"),
    last_seen_at: ago("40 minutes"),
  },
  {
    id: OUT_OF_MACHINE,
    name: "gemini-cli",
    machine: "desktop",
    runs_as: "mike",
    allowed_at: ago("8 days"),
    last_seen_at: ago("7 days"),
    disconnected_at: ago("2 days 3 hours"),
  },
];

/** The token of an agent on a machine. Only the sample has it, and it opens nothing anywhere else. */
const ownTokenOf = (agent: string) => `ata_sample-${agent}`;

/** A version from before agents could sign in from a machine has no table for them, and would show them as agents of Clerk's. */
async function signInFromMachines(place: Place) {
  const { rows } = await place.database.query(
    "select 1 from information_schema.tables where table_name = 'agent_sign_ins'",
  );
  if (rows.length === 0) {
    place.unfit.add("agent_sign_ins");
    return false;
  }
  for (const agent of ON_MACHINES) {
    const { id: agentId, name, machine, runs_as, allowed_at } = agent;
    const { last_seen_at, disconnected_at, in_container = false } = agent;
    await insert(place, "agents", [
      {
        ...{ id: agentId, user_id: OWNER, name, client_id: `cli/${agentId}` },
        returns_to: `the CLI on ${machine}, as ${runs_as}`,
        ...{ approved_at: allowed_at, allowed_at, disconnected_at },
        last_seen_at,
      },
    ]);
    // Disconnecting one deletes its sign-in.
    if (disconnected_at) continue;
    await insert(place, "agent_sign_ins", [
      {
        ...{ agent_id: agentId, user_id: OWNER, name, runs_as, in_container },
        token_hash: createHash("sha256")
          .update(ownTokenOf(agentId))
          .digest("hex"),
        machine_name: machine,
        system: "system" in agent ? agent.system : "linux",
        read_machine_ids:
          "read_machine_ids" in agent ? agent.read_machine_ids : [],
        ...{ checked_at: allowed_at, created_at: allowed_at },
      },
    ]);
  }
  await countAsUnnamed(place);
  return true;
}

/**
 * The owner's sign-in on the studio counts as "Unnamed": an agent with that
 * machine's own token. A version from before that has no place for it, and
 * shows a machine that's signed out.
 */
async function countAsUnnamed(place: Place) {
  const { rows } = await place.database.query(
    "select 1 from information_schema.columns where table_name = 'agent_sign_ins' and column_name = 'from_machine_id'",
  );
  if (rows.length === 0) {
    place.unfit.add("agent_sign_ins.from_machine_id");
    return;
  }
  const since = ago("4 days");
  await insert(place, "agents", [
    {
      ...{ id: UNNAMED, user_id: OWNER, name: "Unnamed" },
      client_id: `cli/${UNNAMED}`,
      returns_to: "the CLI on studio",
      ...{ approved_at: since, allowed_at: since },
      last_seen_at: ago("25 minutes"),
    },
  ]);
  await insert(place, "agent_sign_ins", [
    {
      ...{ agent_id: UNNAMED, user_id: OWNER, name: "Unnamed" },
      // The same as its row in `machines` has.
      token_hash: "studio",
      ...{ machine_name: "studio", system: "darwin" },
      ...{ from_machine_id: STUDIO, created_at: since },
    },
  ]);
}

const REFUSED = [
  {
    user_id: OWNER,
    client_id: "client-refused",
    name: "Claude · mobile browser",
    returns_to: "https://claude.ai",
    issued_for: "https://other.example.com/mcp",
    last_tried_at: ago("2 hours 5 minutes"),
  },
];

const LEVELS: Record<string, Levels> = {
  [ASSISTANT]: {
    linear: "allow",
    google: "ask",
    "google/gmail": "read",
    "google/calendar": "ask",
    "google/drive": "off",
    assistant: "allow",
    sonos: "allow",
    spotify: "allow",
    cloudflare: "ask",
    discord: "ask",
    unifi: "read",
  },
  [CODER]: { linear: "ask", github: "ask", vercel: "ask", cloudflare: "read" },
  [ON_SERVER]: { linear: "ask", github: "ask" },
  [IN_CONTAINER]: { linear: "read", github: "read" },
  [ON_LAPTOP]: { linear: "ask" },
  [ON_STUDIO]: { linear: "ask", github: "ask" },
  [UNNAMED]: {
    linear: "ask",
    github: "read",
    sonos: "allow",
    spotify: "allow",
  },
};

/** Tools with a setting of their own, whatever their column says. */
const CUSTOM_TOOLS = [
  { tool: "assistant_control_lock", setting: "ask" },
  { tool: "assistant_control_cover", setting: "ask" },
  { tool: "cloudflare_delete_firewall_rule", setting: "off" },
].map((each) => ({ ...each, agent_id: ASSISTANT }));

/** What agents and machines called before today. */
const CALLS = [
  { machine_id: LAPTOP, via: "cli", tool: "github_search_code", minutes: 2 },
  { agent_id: ASSISTANT, via: "mcp", tool: "linear_list_issues", minutes: 66 },
  {
    ...{ agent_id: CODER, via: "mcp", tool: "github_get_pr", minutes: 125 },
    error_code: "not_found",
    error_message: "GitHub: There's no pull request 4711 in example/site.",
  },
  {
    ...{ agent_id: ASSISTANT, via: "mcp", minutes: 190 },
    tool: "assistant_control_light",
    input: JSON.stringify({ light: "kitchen", action: "on", brightness: 60 }),
  },
  { machine_id: LAPTOP, via: "cli", tool: "sonos_list_groups", minutes: 1450 },
  {
    ...{ machine_id: LAPTOP, via: "cli", minutes: 1510 },
    tool: "linear_create_issue",
    input: JSON.stringify({ team: "ENG", title: "Clean up the old images" }),
  },
  {
    ...{ agent_id: ASSISTANT, via: "mcp", minutes: 3000 },
    tool: "cloudflare_list_dns_records",
    error_code: "upstream",
    error_message: "Cloudflare: The zone could not be read. Try again later.",
  },
  { agent_id: CODER, via: "mcp", tool: "vercel_list_projects", minutes: 4400 },
].map(({ minutes, ...call }, index) => ({
  ...call,
  user_id: OWNER,
  duration_ms: 180 + index * 90,
  created_at: ago(`${minutes} minutes 20 seconds`),
}));

export const FAILED_CALL = id(389);

/** The reads of one PR, its approval, and a merge that the checks held. */
async function activityExample(place: Place, hasMachines: boolean) {
  const agent = hasMachines ? IN_CONTAINER : CODER;
  const via = hasMachines ? "cli" : "mcp";
  const repo = "uptonm/agent-tools";
  const pr = 347;
  const request = id(390);
  const run = id(391);
  // The actions used to set up the sample belong to the preceding work session.
  await place.database.query(
    "update activity set created_at = created_at - interval '20 minutes' where user_id = $1 and created_at > now() - interval '30 seconds'",
    [OWNER],
  );
  await insert(place, "runs", [
    {
      id: run,
      user_id: OWNER,
      agent_id: agent,
      issue_id: id(347),
      task: "UPT-347",
      worker_run: "sample-environment/sample-activity",
      plan: id(352),
      attempt: 1,
      model: "grokBuild/claude-opus-5-6",
      state: "done",
      encrypted_text: seal(
        Buffer.from(place.stack.env.KEY_ENCRYPTION_KEY, "base64"),
        `${OWNER}/run/${run}/text`,
        "sample history",
      ),
      version: "sample",
      created_at: ago("40 minutes"),
      ended_at: ago("2 minutes"),
    },
  ]);
  const merged = {
    user_id: OWNER,
    agent_id: agent,
    via,
    tool: "github_merge_pr",
    approval_id: request,
    input: JSON.stringify({ repo, pr, method: "merge", confirm: true }),
  };
  await insert(place, "approvals", [
    {
      id: request,
      user_id: OWNER,
      agent_id: agent,
      service: "github",
      tool: merged.tool,
      worker_run_id: run,
      digest: "sample-checks",
      connection: "github",
      status: "done",
      created_at: ago("7 minutes"),
      changed_at: ago("2 minutes 57 seconds"),
    },
  ]);
  await insert(place, "activity", [
    {
      ...merged,
      created_at: ago("7 minutes"),
      error_code: "approval_required",
      duration_ms: 65,
    },
    {
      ...merged,
      id: FAILED_CALL,
      created_at: ago("3 minutes"),
      error_code: "upstream",
      error_message:
        "GitHub refused the merge while the required browser checks were pending.",
      duration_ms: 2_200,
    },
    ...Array.from({ length: 14 }, (_, index) => ({
      user_id: OWNER,
      agent_id: agent,
      created_at: ago(`${6 * 60 + index * 50} seconds`),
      via,
      tool: "github_get_pr_checks",
      input: JSON.stringify({ repo, pr }),
      duration_ms: 110 + index * 36,
    })),
    ...[
      [
        "1 minute",
        "tasks_report",
        {
          run,
          is: "done",
          pullRequest: `https://github.com/${repo}/pull/${pr}`,
        },
        null,
        260,
      ],
      ["5 minutes", "github_list_pr_reviews", { repo, pr }, null, 650],
      [
        "4 minutes",
        "linear_update_issue",
        { issue: "UPT-347" },
        "unfinished",
        0,
      ],
      ["8 minutes", "github_get_pr", { repo, pr }, null, 710],
      ["9 minutes", "linear_get_issue", { issue: "UPT-347" }, null, 290],
      [
        "10 minutes",
        "github_search_code",
        { repo, query: "queue routing" },
        null,
        710,
      ],
      [
        "12 minutes",
        "github_comment_on_pr",
        { repo, pr, body: "(68 characters)" },
        "unfinished",
        0,
      ],
    ].map(([at, tool, input, error, ms]) => ({
      user_id: OWNER,
      agent_id: agent,
      created_at: ago(String(at)),
      via,
      tool,
      input: JSON.stringify(input),
      error_code: error,
      duration_ms: ms,
    })),
  ]);
}

/** What agents ask for, and what became of it. The last one was asked last. */
const REQUESTS = [
  {
    agent: ASSISTANT,
    tool: "cloudflare_delete_dns_record",
    input: { zone: "example.com", record: idOf("www") },
    is: "denied",
    asked: "6 hours",
    changed: "5 hours 2 minutes",
  },
  {
    agent: CODER,
    tool: "linear_comment_on_issue",
    input: { issue: "ENG-15", body: "The build is green again." },
    is: "done",
    asked: "4 hours",
    changed: "3 hours 2 minutes",
  },
  {
    agent: CODER,
    tool: "linear_comment_on_issue",
    input: {
      issue: "ENG-18",
      body: "The disk of the third runner was full.\n\nI cleaned it up and started the build again.",
    },
    is: "waiting",
    asked: "1 hour 5 minutes",
  },
  {
    agent: ON_SERVER,
    tool: "linear_comment_on_issue",
    input: { issue: "ENG-12", body: "The tests pass on the server now." },
    is: "waiting",
    asked: "12 minutes 20 seconds",
  },
  {
    agent: ASSISTANT,
    tool: "cloudflare_update_dns_record",
    input: {
      zone: "example.com",
      record: idOf("www"),
      content: "new.example.net",
    },
    is: "waiting",
    asked: "2 minutes 20 seconds",
  },
  {
    agent: ASSISTANT,
    tool: "spotify_api_reorder_or_replace_playlists_items",
    input: {
      playlist_id: spotifyId("RadioMix"),
      uris: `spotify:track:${spotifyId("Radio1")}`,
    },
    is: "waiting",
    asked: "1 minute 10 seconds",
  },
];

const LOG_EVENTS = [
  [
    "12 minutes 20 seconds",
    "question",
    "When may I restart the build server?",
    "Build tools",
    "Worker · DEMO-24",
    "codex",
    "partial",
  ],
  [
    "55 minutes",
    "approval",
    "Publish the preview build",
    "Preview builds",
    "Taylor",
    "claude",
    "partial",
  ],
  [
    "1 hour 13 minutes",
    "test",
    "Open the preview on the spare phone",
    "Preview builds",
    "Morgan",
    "cursor",
    "opened",
  ],
  [
    "2 hours 17 minutes",
    "access",
    "Allow access to the shared calendar",
    "Team calendar",
    "Taylor",
    "claude",
    "delivered",
  ],
  [
    "3 hours 47 minutes",
    "approval",
    "Start the accessibility review",
    "Design review",
    "Taylor",
    "claude",
    "opened",
  ],
  [
    "4 hours 13 minutes",
    "question",
    "Which browsers should the preview support?",
    "Browser support",
    "Worker · DEMO-27",
    "codex",
    "answered",
  ],
  [
    "4 hours 52 minutes",
    "test",
    "Send a test from Notifications",
    "Notifications",
    "Agent Tools",
    "",
    "delivered",
  ],
  [
    "5 hours 31 minutes",
    "approval",
    "Approve the new report format",
    "Reports",
    "Morgan",
    "cursor",
    "opened",
  ],
  [
    "6 hours 2 minutes",
    "access",
    "Connect the shared project folder",
    "Project files",
    "Morgan",
    "cursor",
    "delivered",
  ],
  [
    "6 hours 46 minutes",
    "question",
    "Keep the old export or replace it?",
    "Reports",
    "Worker · DEMO-15",
    "codex",
    "answered",
  ],
  [
    "7 hours 55 minutes",
    "test",
    "Try the new sign-in link",
    "Device sign-in",
    "Taylor",
    "claude",
    "opened",
  ],
  [
    "8 hours 11 minutes",
    "approval",
    "Enable the demo connector",
    "Connectors",
    "Taylor",
    "claude",
    "failed",
  ],
  [
    "9 hours 5 minutes",
    "access",
    "Share the staging dashboard",
    "Workspace",
    "Morgan",
    "cursor",
    "opened",
  ],
  [
    "10 hours 6 minutes",
    "question",
    "Who can approve the staging deploy?",
    "Preview builds",
    "Worker · DEMO-18",
    "codex",
    "answered",
  ],
  [
    "1 day 1 hour",
    "test",
    "Open the report on a small screen",
    "Reports",
    "Morgan",
    "cursor",
    "delivered",
  ],
  [
    "1 day 3 hours",
    "approval",
    "Post the draft release notes",
    "Releases",
    "Taylor",
    "claude",
    "opened",
  ],
  [
    "1 day 5 hours",
    "question",
    "Should the demo wallpaper follow the theme?",
    "Design review",
    "Worker · DEMO-27",
    "codex",
    "answered",
  ],
  [
    "1 day 6 hours",
    "test",
    "Check the sign-in flow in Firefox",
    "Device sign-in",
    "Morgan",
    "cursor",
    "opened",
  ],
  [
    "2 days 4 hours",
    "access",
    "Give the demo account read access",
    "Workspace",
    "Taylor",
    "claude",
    "delivered",
  ],
  [
    "2 days 6 hours",
    "approval",
    "Start the connector review",
    "Connectors",
    "Taylor",
    "claude",
    "delivered",
  ],
  [
    "2 days 7 hours",
    "test",
    "Try replying to the preview question",
    "Approvals",
    "Morgan",
    "cursor",
    "opened",
  ],
] as const;

export const SAMPLE_NOTIFICATION = id(8700);

export async function notificationHistory(place: Place) {
  const { stack, database } = place;
  const key = Buffer.from(stack.env.KEY_ENCRYPTION_KEY, "base64");
  const names = ["Chrome on a Mac", "iPad", "iPhone", "Firefox"];
  const devices = names.map((name, index) => {
    const { subscription } = stack.push.addBrowser();
    const id = createHash("sha256").update(subscription.address).digest("hex");
    const expired = name === "iPhone";
    return {
      id,
      user_id: OWNER,
      name,
      is_on: name !== "Firefox",
      added_at: ago(`${12 - index} days`),
      last_at: ago(expired ? "2 hours" : "5 minutes"),
      failed_since: expired ? ago("5 minutes") : null,
      encrypted_subscription: expired
        ? null
        : seal(key, `${OWNER}/device/${id}`, JSON.stringify(subscription)),
    };
  });
  await insert(place, "devices", devices);
  const { rows: sendTimes } = await database.query<{ sent: Date }>(
    "select now() - lag::interval as sent from unnest($1::text[]) with ordinality as times(lag, seq) order by seq",
    [LOG_EVENTS.map(([at]) => at)],
  );
  const { rows: approved } = await database.query(
    "select id from decisions where user_id = $1 and answer in ('yes', 'no', 'choice') order by id limit 1",
    [OWNER],
  );
  const { rows: pending } = await database.query(
    "select id from approvals where user_id = $1 and status = 'waiting' order by id limit 1",
    [OWNER],
  );
  const { rows: questions } = await database.query(
    "select id from decisions where user_id = $1 and kind = 'message-question' and status = 'waiting' order by created_at desc limit 1",
    [OWNER],
  );
  await insert(
    place,
    "notifications",
    LOG_EVENTS.map(
      ([at, reason, title, context, from, model, outcome], index) => {
        const notificationId = id(8700 + index);
        const label = `${OWNER}/notification/${notificationId}`;
        const request =
          outcome === "answered"
            ? approved[0]?.id
            : index === 0
              ? questions[0]?.id
              : reason === "approval"
                ? pending[0]?.id
                : undefined;
        const path = request
          ? `/approvals/${request}`
          : reason === "test"
            ? "/notifications"
            : "/tasks";
        const sentAt = sendTimes[index]?.sent;
        const attemptedAt = sentAt?.toISOString();
        const results = devices
          .slice(0, 3)
          .map(({ id, name }, deviceIndex) => ({
            id,
            name,
            result:
              outcome === "failed"
                ? "failed"
                : outcome === "partial" && name === "iPhone"
                  ? "ended"
                  : "sent",
            loud: index % 3 !== 0,
            silence: index % 3 === 0 ? "recent" : undefined,
            attemptedAt,
            elapsedMs: [1000, 1400, 800][deviceIndex],
          }));
        const disabled = devices
          .filter(({ is_on }) => !is_on)
          .map(({ id, name }) => ({ id, name }));
        return {
          id: notificationId,
          user_id: OWNER,
          reason,
          request_id: request ?? null,
          content: seal(
            key,
            label,
            JSON.stringify({
              title,
              context,
              from,
              model,
              path,
              text: reason === "question" ? `asks: “${title}”` : title,
            }),
          ),
          deliveries: seal(
            key,
            `${label}/deliveries`,
            JSON.stringify({
              results: JSON.stringify(results),
              disabled: JSON.stringify(disabled),
            }),
          ),
          created_at: sentAt ?? ago(at),
          opened_at: outcome === "opened" ? ago(at) : null,
        };
      },
    ),
  );
}

/** One on a machine has a token of its own, and the others have Clerk's. */
const tokenOf = ({ stack }: Pick<Place, "stack">, agent: string) =>
  ON_MACHINES.some(({ id }) => id === agent)
    ? ownTokenOf(agent)
    : stack.clerk.issueToken(`client-${agent}`, OWNER, {
        audience: "https://tools.example.com/api/mcp",
      });

/** Calls a tool as one of the agents does, and returns what it hears, and whether that's an error. */
export async function callAs(
  { clients, stack }: Pick<Place, "clients" | "stack">,
  agent: string,
  tool: string,
  input: Record<string, unknown>,
) {
  const token = tokenOf({ stack }, agent);
  const { text, isError } = await clients.callMcp(token, tool, input);
  return { text, isFailure: isError === true };
}

/** An agent was only now seen because it called. This says again when it was really last seen. */
export async function seenAsBefore({ database }: Pick<Place, "database">) {
  for (const { id: agent, last_seen_at } of [...AGENTS, ...ON_MACHINES]) {
    await database.query(
      "update agents set last_seen_at = now() - $2::interval where id = $1",
      [agent, last_seen_at?.ago ?? null],
    );
  }
}

/** An agent on a machine that ran `agent-tools agent add` two minutes ago, and waits for the owner. */
const ASKING = {
  code: "MNPQ-RSTV",
  token_hash: "of-a-token-that-nobody-has",
  name: "little-server",
  system: "linux",
  status: "agent_waiting",
  network: "a-network",
  created_at: ago("2 minutes"),
  agent_name: "claude-code",
  runs_as: "claude",
  in_container: false,
};

/** A machine that ran `agent-tools login` a minute ago, and waits for the owner to say what its sign-in counts as. */
const MACHINE_ASKING = {
  code: "BCDF-KLMN",
  token_hash: "of-a-machine-that-asks",
  name: "new-laptop",
  system: "darwin",
  status: "waiting",
  network: "a-network",
  created_at: ago("1 minute"),
};

/** A version from before agents could ask this way has nowhere to show one, and would take the row for a machine's. */
async function askFromMachine(place: Place) {
  await insert(place, "machine_requests", [MACHINE_ASKING]);
  const { rows } = await place.database.query(
    "select 1 from information_schema.columns where table_name = 'machine_requests' and column_name = 'agent_name'",
  );
  if (rows.length > 0) await insert(place, "machine_requests", [ASKING]);
  else place.unfit.add("machine_requests.agent_name");
}

/** The agents really ask, so that each version saves a request in its own way. One on a machine has a token of its own. */
async function askForChanges(place: Place, hasMachines: boolean) {
  const { database } = place;
  const onMachines = new Set(ON_MACHINES.map(({ id: agent }) => agent));
  for (const { agent, tool, input, is, asked, changed } of REQUESTS) {
    if (onMachines.has(agent) && !hasMachines) continue;
    const { text } = await callAs(place, agent, tool, {
      ...input,
      confirm: true,
    });
    const [request] = text.match(/[0-9a-f-]{36}/) ?? [];
    if (!request) throw new Error(`${tool} didn't ask: ${text}`);
    await database.query(
      `update approvals set status = $2, created_at = now() - $3::interval, changed_at = now() - $4::interval,
        encrypted_input = case when $2 = 'waiting' then encrypted_input end where id = $1`,
      [request, is, asked, changed ?? asked],
    );
    // An agent on a machine calls with the CLI. Here it asked over MCP, which takes the same sign-in.
    await database.query(
      "update activity set created_at = now() - $1::interval, duration_ms = 40, via = $3 where approval_id = $2",
      [asked, request, onMachines.has(agent) ? "cli" : "mcp"],
    );
  }
}

/** Two requests for the owner and an acknowledgment for the record. */
const MESSAGES = [
  {
    text: "Plug the backup disk back in",
    steps:
      "It's the small black one next to the router.\n\n1. Plug it into the free port at the back\n2. Wait until its light stays on\n\nThe manual is at https://docs.example.com/backup-disk?page=2.",
    asked: "40 minutes 20 seconds",
  },
  {
    text: "When may I restart the build server?",
    answers: "Now\nTonight after 10\nOn Sunday",
    asked: "12 minutes 20 seconds",
  },
  { text: "Thanks, received.", asked: "52 minutes" },
];

/** Show both the answer in Approvals and the answering agent's Activity. */
async function answerExample(place: Place) {
  const { rows } = await place.database.query(
    "select to_regclass('approval_answers') as answers",
  );
  if (!rows[0].answers) return;

  await insert(
    place,
    "agent_tools",
    [
      "approvals_list_pending",
      "approvals_get_approval",
      "approvals_answer",
    ].map((tool) => ({ agent_id: ASSISTANT, tool, setting: "allow" })),
  );
  const sent = await callAs(place, CODER, "messages_ask_owner", {
    text: "When may I restart the preview server?",
    answers: "Now\nTomorrow morning",
    confirm: true,
  });
  const { id } = JSON.parse(sent.text);
  const read = await callAs(place, ASSISTANT, "approvals_get_approval", { id });
  const {
    approval: { seen },
  } = JSON.parse(read.text);
  const answered = await callAs(place, ASSISTANT, "approvals_answer", {
    id,
    seen,
    decision: "answer",
    text: "Tomorrow morning, after the backup finishes.",
    confirm: true,
  });
  if (answered.isFailure) throw new Error(answered.text);
  await place.database.query(
    "update approval_answers set answered_at = now() - interval '20 minutes' where item_id = $1",
    [id],
  );

  const tool = "google_gmail_send_message";
  await insert(place, "agent_tools", [
    { agent_id: CODER, tool, setting: "ask" },
  ]);
  const mail = await callAs(place, CODER, tool, {
    to: ASKED_ABOUT,
    subject: "Backup disk",
    body: "I plugged in the backup disk.",
    confirm: true,
  });
  const [request] = mail.text.match(/[0-9a-f-]{36}/) ?? [];
  if (!request) throw new Error(`Gmail didn't ask: ${mail.text}`);
  const got = await callAs(place, ASSISTANT, "approvals_get_approval", {
    id: request,
  });
  const approved = await callAs(place, ASSISTANT, "approvals_answer", {
    id: request,
    seen: JSON.parse(got.text).approval.seen,
    decision: "yes",
    confirm: true,
  });
  if (approved.isFailure) {
    throw new Error(`Gmail didn't follow up: ${approved.text}`);
  }
  const waiting = await place.database.query(
    "update approvals set created_at = now() - interval '21 minutes' where id = $1 and status = 'waiting' and encrypted_question is not null",
    [request],
  );
  if (!waiting.rowCount) throw new Error("Gmail didn't ask a follow-up.");
  await place.database.query(
    "update approval_answers set answered_at = now() - interval '20 minutes' where item_id = $1",
    [request],
  );
}

/** The coding agent sends them, once this version has messages. */
async function askTheOwner(place: Place) {
  const { database, clients, unfit } = place;
  const { rows } = await database.query(
    "select to_regclass('messages_to_owner') as messages",
  );
  if (!rows[0].messages) {
    unfit.add("messages_to_owner");
    return;
  }
  const [own, level] = [{ agent_id: CODER }, "allow"];
  const part = { ...own, part: "messages", level };
  await insert(place, "agent_levels", [{ ...own, service: "messages", level }]);
  await insert(place, "agent_part_levels", [{ ...part, service_level: level }]);
  await insert(place, "agent_columns", [{ ...part, ...COLUMNS.allow }]);
  for (const { asked, ...input } of MESSAGES) {
    const { text } = await clients.callMcp(
      tokenOf(place, CODER),
      "messages_ask_owner",
      { ...input, confirm: true },
    );
    const [message] = text.match(/[0-9a-f-]{36}/) ?? [];
    if (!message) throw new Error(`The message wasn't sent: ${text}`);
    for (const table of ["messages_to_owner", "decisions"]) {
      await database.query(
        `update ${table} set created_at = now() - $1::interval where id = $2`,
        [asked, message],
      );
    }
    await database.query(
      "update activity set created_at = now() - $1::interval, duration_ms = 40 where tool = 'messages_ask_owner' and created_at > now() - interval '2 minutes'",
      [asked],
    );
  }
}

/** The owner has more repos than Agent Tools may get to. These are off. */
const MORE_REPOS = ["dotfiles", "photo-frame", "tax-tables"].map(
  (name) => `example/${name}`,
);

/** The site copies the specs from the fake repos itself, and the owner has seen all but the last pushes. */
async function copySpecs({ database, clients, stack, unfit }: Place) {
  const { rows } = await database.query(
    "select to_regclass('repo_looks') as looks",
  );
  if (!rows[0].looks) {
    unfit.add("repo_looks");
    return;
  }
  const { repos } = stack.github;
  const added = new Map<string, ReturnType<typeof repos.add>>();
  // By the clock of the sample, as everything here.
  const now = Date.now();
  const push = (isNews: boolean) => {
    for (const { repo, files, by, hoursAgo, message, ...rest } of SPEC_PUSHES) {
      if (Boolean(rest.isNews) !== isNews) continue;
      const own = added.get(repo) ?? repos.add(repo);
      added.set(repo, own);
      own.push(files, {
        by,
        message,
        at: new Date(now - hoursAgo * 3_600_000),
      });
    }
  };
  const look = async (lookedAt: string) => {
    const page = await clients.createBrowser(OWNER).open("/specs");
    // It's all there once the whole page is.
    await page.text();
    await database.query(`update repo_looks set looked_at = ${lookedAt}`);
  };
  /** The owner switches on the ones with specs, and later one more. */
  const isOn = new Set<number>();
  const switchOn = async (...some: readonly { id: number; name: string }[]) => {
    const rows = some
      .filter(({ id }) => !isOn.has(id))
      .map(({ id, name }) => ({
        ...{ user_id: OWNER, service: "github" },
        ...{ item_id: String(id), name },
      }));
    for (const { id } of some) isOn.add(id);
    await insert({ database, unfit }, "connection_picks", rows);
  };
  push(false);
  // The queue works on the last one.
  await switchOn(...added.values(), repos.add("acme/web"));
  await look("now() - interval '1 hour'");
  await database.query("update repo_texts set approved_blob = blob");
  push(true);
  await switchOn(...added.values());
  await look("now()");
  await database.query(
    "update repo_folders set read_at = now() - interval '2 days' where folder = 'docs/specs' and name = 'example/garden'",
  );
  for (const name of MORE_REPOS) repos.add(name);
  repos.add("example/first-website").isArchived = true;
}

/** The same for the rules and skills, after the owner picked their repo. */
async function copyRules({ database, clients, stack, unfit }: Place) {
  const { rows } = await database.query(
    "select to_regclass('repo_looks') as looks",
  );
  if (!rows[0].looks) return;
  const repo = stack.github.repos.add(RULES_REPO, RULES_FIRST);
  await insert({ database, unfit }, "connection_picks", [
    {
      ...{ user_id: OWNER, service: "github" },
      ...{ item_id: String(repo.id), name: repo.name },
    },
  ]);
  await insert({ database, unfit }, "repo_folders", [
    {
      ...{ user_id: OWNER, folder: "rules", repo_id: repo.id },
      ...{ name: repo.name, branch: repo.branch, is_archived: false },
    },
  ]);
  const look = async () => {
    // A version without the page has nothing there to open.
    const page = await clients.createBrowser(OWNER).open("/rules");
    await page.text();
    await database.query(
      "update repo_looks set looked_at = now() - interval '1 hour' where folder = 'rules'",
    );
  };
  await look();
  await database.query(
    "update repo_texts set approved_blob = blob where folder = 'rules'",
  );
  repo.push(RULES_NEWS);
  await look();
}

export const SAMPLE_PROPOSAL = id(8750);

/** An older proposal with its author on the suggestion row. */
async function specProposal(place: Place) {
  const { rows } = await place.database.query<{ repo_id: string }>(
    "select repo_id from repo_folders where user_id = $1 and folder = 'docs/specs' and name = 'example/basement'",
    [OWNER],
  );
  const repo = rows[0];
  if (!repo) return;
  const key = Buffer.from(place.stack.env.KEY_ENCRYPTION_KEY, "base64");
  const about = id(8751);
  const choice = id(8752);
  const path = `${repo.repo_id}/docs/specs/review-notes.md`;
  const kind = "specs";
  const textDigest = createHmac("sha256", key)
    .update(JSON.stringify(["suggestions for", OWNER, kind, path]))
    .digest("base64url");
  await insert(place, "decisions", [
    {
      id: SAMPLE_PROPOSAL,
      user_id: OWNER,
      kind,
      about,
      status: "waiting",
      encrypted_title: seal(
        key,
        `${OWNER}/decision/${SAMPLE_PROPOSAL}/${kind}/${about}/title`,
        "A new spec: Release review",
      ),
      created_at: ago("45 minutes"),
    },
  ]);
  await insert(place, "suggestions", [
    {
      id: choice,
      user_id: OWNER,
      agent_id: ASSISTANT,
      kind,
      request: about,
      text_digest: textDigest,
      digest: "sample-release-review",
      status: "waiting",
      encrypted_change: seal(
        key,
        `${OWNER}/suggestion/${choice}/${ASSISTANT}/${kind}/${textDigest}/change`,
        JSON.stringify({
          place: path,
          section: "",
          after:
            "# Release review\n\nRecord the tested browser widths before shipping.\n",
          why: "So the reviewer can see which layouts were tested.",
        }),
      ),
    },
  ]);
}

/** Fills the site as if the owner, a few agents and machines had used it for some weeks. */
export async function fillWithData(place: Place) {
  const { database } = place;
  await database.query(
    "update machines set name = 'little-server', system = 'linux', created_at = now() - interval '21 days'",
  );
  await insert(place, "machines", MACHINES);
  await insert(place, "agents", AGENTS);
  await insert(place, "refused_agents", REFUSED);
  const hasMachines = await signInFromMachines(place);
  const onMachines = new Set(ON_MACHINES.map(({ id: agent }) => agent));
  for (const [agent, levels] of Object.entries(LEVELS)) {
    if (onMachines.has(agent) && !hasMachines) continue;
    if (
      agent === UNNAMED &&
      place.unfit.has("agent_sign_ins.from_machine_id")
    ) {
      continue;
    }
    await savePermissions(place, agent, levels);
  }
  await insert(place, "agent_tools", [
    ...CUSTOM_TOOLS,
    {
      agent_id: ASSISTANT,
      tool: "api:spotify/playlists:reads",
      setting: "ask",
      since: 1,
    },
    {
      agent_id: ASSISTANT,
      tool: "api:spotify/playlists:writes",
      setting: "ask",
      since: 1,
    },
    {
      agent_id: ASSISTANT,
      tool: "api:spotify/library:reads",
      setting: "allow",
      since: 1,
    },
    {
      agent_id: ASSISTANT,
      tool: "api:spotify/library:writes",
      setting: "off",
      since: 1,
    },
  ]);
  if (existsSync(join(place.repo, "packages/spotify/api/calls.json"))) {
    const agentsPage = existsSync(
      join(place.repo, "apps/mcp/app/(modules)/agents/connect/page.tsx"),
    )
      ? "/agents/connect"
      : "/agents";
    await place.clients.createBrowser(OWNER).open(agentsPage);
    await database.query(
      "update presets set permissions = (permissions::jsonb || $1::jsonb || jsonb_build_object('tools', permissions::jsonb->'tools' || $2::jsonb))::json where user_id = $3 and name = 'Standard'",
      [
        {
          groups: {
            "spotify/playlists": { reads: "allow", writes: "ask", upTo: 1 },
          },
          toolVersions: { spotify_api_reorder_or_replace_playlists_items: 1 },
        },
        { spotify_api_reorder_or_replace_playlists_items: "off" },
        OWNER,
      ],
    );
  }
  await insert(place, "activity", CALLS);
  await askFromMachine(place);
  await askForChanges(place, hasMachines);
  await askTheOwner(place);
  await answerExample(place);
  await activityExample(place, hasMachines);
  await copySpecs(place);
  // A token saved before verification. Replace it against the fake GitHub to see no expiry.
  place.stack.github.personal.omitExpiry = true;
  const key = Buffer.from(place.stack.env.KEY_ENCRYPTION_KEY, "base64");
  const version = "sample";
  await insert(place, "github_personal_tokens", [
    {
      user_id: OWNER,
      version,
      encrypted_token: seal(
        key,
        `${OWNER}/github/personalToken/${version}`,
        JSON.stringify({ token: "sample" }),
      ),
      encrypted_metadata: seal(
        key,
        `${OWNER}/github/personalMetadata/${version}`,
        JSON.stringify({ name: "Agent Tools dual auth", length: "6" }),
      ),
    },
  ]);
  await specProposal(place);
  await copyRules(place);
  await seenAsBefore(place);
  // Change the profiles after the records and notifications were made.
  await insert(
    place,
    "agent_profiles",
    [
      {
        agent_id: ASSISTANT,
        display_name: "Aster Star",
        picture:
          "data:image/webp;base64,UklGRjABAABXRUJQVlA4ICQBAAAQBwCdASowADAAPp0+nUmloyMhLjQLMLATiWcAdgAq2atzcyKoB0RPQAJt6Qa6He2uCMb8DAtweAY2mhivMHkwgAD+8U2v/qIiCkXr/4bVWaxOArSLTPhtNtnPz4KwUitNtp2ZVDG/obBkSIyH8eofj/XA6lvMwUsVs7f/fp19pcntYVZVy+HzWdtCzNJH6YQ/3w30lyztGaoaW1wxemKNp4mPCutzB0+zL6ML2X6n+KRLu2MAw95dIKrWylhe7z5ngfYlUwTn4s0YTjchtKc/9NH0RbaTi3x9nkK2ugfxMy9U3FSjpLC/N2/fFcKp48szUAMWsTlu0y/IBN9M11C+yLQsD/Bdec9zL5gEKR7ERV1bI23/jjU3vte0oM1FE6687QgA",
      },
      {
        agent_id: CODER,
        display_name: "Juniper Vale",
        picture:
          "data:image/webp;base64,UklGRhABAABXRUJQVlA4IAQBAAAwBgCdASowADAAPok4lEglI6IhPHYIAKARCWIAuSGKO+hUlZ96jUjVraqyRT/PQitwDOiBIFEMNxNAAP7wmmY7/kdhDdgpd+48cMzjYyS34miaEVGjll7EZHBqZk/HvlOIlVbpvjQMrJx9X4WuljI/146gPkNnJkGUPw+moO+FvFjGo9+WXF5J/I9+pF1mjp4MFCjzFc8b92M77H8+UuxpGx8iMlakXqomZctGUxvJ9HQBR3BzarFqVSd7asPC3QlfmhbvcpmFbXxtVy0DgGQNWZu8i2d/jIz+/ZmAobY+Yx89g1KSrd3A7sKMUXiL7ZvUaM/nALb1bqYISXVGwGkAAWcAAA==",
      },
      {
        agent_id: IN_CONTAINER,
        display_name: "Cobalt Ring",
        picture:
          "data:image/webp;base64,UklGRo4BAABXRUJQVlA4IIIBAACQCwCdASowADAAPp1KnUulpCKho4sAsBOJZACy/9qCyU/0r24DZAP4AfBnqy/9V5C/of2AP1T9AD11+i7+pKwv4EZXcaQttk1UB2OoTDUF1cgHhTEhtuWk+sSMLbjF1L7BDvtjAAD8IZao3IcXntuGMEUUHiE1a9+o5V3AVUn1tWziZM127b4GIx30D0fMmjuT2K9V5MLxsFrUTuJl2uB0vp1bf4mxrtjcb/B76RQxZslTXIjOKPONjKnzGrjrmbv4KsXEtAMZ+ybLQMWHpIYYnHFBAEOpA0Rihi4TMQK4/MyW1k0Obrca4ZZaZCjuW5MI2UPaJZW2cN3kYs9CoifujQzf5AzTEuatgXNhkaBuqJB/Xft9yvqUxT/9Tn0/zQ66Vn5J+LOmicHA9zG8kLM0JhqcqziHMGkNlUMeJapB0b1Q6Quyhn2Ea9TTcXj3MGT+bdSt2qdugx30fht1qIvlJFeBzHkhaN1OpO6ypJzDJ2F9+7c53A0ZcAl0fozRLAAAAA==",
      },
    ].filter(({ agent_id }) => hasMachines || agent_id !== IN_CONTAINER),
  );
  if (
    existsSync(
      join(place.repo, "apps/mcp/app/(modules)/agents/access-summary.tsx"),
    )
  ) {
    await database.query(
      "update agents set paused_at = now() - interval '5 minutes' where id = $1",
      [CODER],
    );
    await insert(place, "agent_access_events", [
      {
        user_id: OWNER,
        agent_id: ASSISTANT,
        kind: "permissions",
        created_at: ago("3 minutes"),
      },
      {
        user_id: OWNER,
        agent_id: CODER,
        kind: "paused",
        created_at: ago("5 minutes"),
      },
      {
        user_id: OWNER,
        agent_id: CODER,
        kind: "allowed",
        created_at: ago("9 days"),
      },
    ]);
  }
}
