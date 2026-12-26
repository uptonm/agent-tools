import type { Pool } from "pg";
import type { createClients } from "../../../tests/clients";
import { OWNER } from "../../../tests/fake-clerk";
import { idOf } from "../../../tests/fake-cloudflare-data";
import type { LocalStack } from "../../../tests/local-stack";
import { SPEC_PUSHES } from "./specs";

/** What the site has in it when somebody has used it for a while. All of it is invented. */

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
export const INSPECTOR = id(13);
export const NEWCOMER = id(14);
export const FORMER = id(15);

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
].map((each) => ({ ...each, user_id: OWNER, token_hash: each.name }));

const AGENTS = [
  {
    id: ASSISTANT,
    name: "House assistant",
    returns_to: "https://assistant.example",
    approved_at: ago("12 days"),
    allowed_at: ago("12 days"),
    last_seen_at: ago("2 minutes 20 seconds"),
  },
  {
    id: CODER,
    name: "Coding agent",
    returns_to: "https://code.example",
    approved_at: ago("9 days"),
    allowed_at: ago("9 days"),
    last_seen_at: ago("1 hour 5 minutes"),
  },
  {
    id: INSPECTOR,
    name: "Inspector",
    returns_to: "http://localhost:6274",
    approved_at: ago("8 days"),
    allowed_at: ago("8 days"),
  },
  {
    id: NEWCOMER,
    name: "Trip planner",
    returns_to: "https://trips.example",
    approved_at: ago("4 minutes 20 seconds"),
  },
  {
    id: FORMER,
    name: "Old helper",
    returns_to: "https://helper.example",
    approved_at: ago("30 days"),
    allowed_at: ago("30 days"),
    last_seen_at: ago("5 days"),
    disconnected_at: ago("4 days 1 hour"),
  },
].map((each) => ({ ...each, user_id: OWNER, client_id: `client-${each.id}` }));

const REFUSED = [
  {
    user_id: OWNER,
    client_id: "client-refused",
    name: "Shopping helper",
    returns_to: "https://shopping.example",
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
  [INSPECTOR]: { linear: "read" },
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
];

/** Where notifications go. They have no address, so none is ever sent. */
const DEVICES = [
  {
    name: "iPhone",
    added_at: ago("12 days"),
    last_at: ago("2 minutes 20 seconds"),
  },
  {
    name: "Chrome on a Mac",
    added_at: ago("10 days"),
    last_at: ago("1 hour 5 minutes"),
  },
  { name: "iPad", added_at: ago("6 days"), is_on: false },
].map((each) => ({ ...each, user_id: OWNER, id: each.name }));

const tokenOf = ({ stack }: Pick<Place, "stack">, agent: string) =>
  stack.clerk.issueToken(`client-${agent}`, OWNER, {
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
  for (const { id: agent, last_seen_at } of AGENTS) {
    await database.query(
      "update agents set last_seen_at = now() - $2::interval where id = $1",
      [agent, last_seen_at?.ago ?? null],
    );
  }
}

/** The agents really ask, so that each version saves a request in its own way. */
async function askForChanges(place: Place) {
  const { database } = place;
  for (const { agent, tool, input, is, asked, changed } of REQUESTS) {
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
    await database.query(
      "update activity set created_at = now() - $1::interval, duration_ms = 40 where approval_id = $2",
      [asked, request],
    );
  }
}

/** What only the owner can do or answer. */
const MESSAGES = [
  {
    text: "Plug the backup disk back in",
    steps:
      "It's the small black one next to the router.\n\n1. Plug it into the free port at the back\n2. Wait until its light stays on",
    asked: "40 minutes 20 seconds",
  },
  {
    text: "When may I restart the build server?",
    answers: "Now\nTonight after 10\nOn Sunday",
    asked: "12 minutes 20 seconds",
  },
];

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
    for (const { repo, files, by, hoursAgo, ...rest } of SPEC_PUSHES) {
      if (Boolean(rest.isNews) !== isNews) continue;
      const own = added.get(repo) ?? repos.add(repo);
      added.set(repo, own);
      own.push(files, { by, at: new Date(now - hoursAgo * 3_600_000) });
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
  await look("now() + interval '1 year'");
  for (const name of MORE_REPOS) repos.add(name);
  repos.add("example/first-website").isArchived = true;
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
  for (const [agent, levels] of Object.entries(LEVELS)) {
    await savePermissions(place, agent, levels);
  }
  await insert(place, "agent_tools", CUSTOM_TOOLS);
  await insert(place, "activity", CALLS);
  await insert(place, "devices", DEVICES);
  await askForChanges(place);
  await askTheOwner(place);
  await copySpecs(place);
  await seenAsBefore(place);
}
