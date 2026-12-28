import type { Pool } from "pg";
import { ENVIRONMENT } from "../../../tests/fake-t3-code-data";
import {
  ASSISTANT,
  CODER,
  FAILED_CALL,
  FORMER,
  NEWCOMER,
  ON_SERVER,
  OUT_OF_MACHINE,
  SAMPLE_NOTIFICATION,
  UNNAMED,
} from "../sample/data";
import type { Sample } from "../sample/start";
import type { State } from "../sample/states";

/** Every page that's compared. A new page of the app gets a line here, and a test says so if it doesn't. */
export interface PagePlan {
  /** What it's called in the pull request. */
  name: string;
  /** Undefined when this version has no such page. */
  path: string | ((database: Pool) => Promise<string | undefined>);
  /** Finds the actual address when the route includes a version that only the running site knows. */
  resolve?: (sample: Sample) => Promise<string | undefined>;
  state: State;
  /** For the page about an address that has none. */
  isNotFound?: boolean;
}

/** The newest request with this status. */
const request = (status: string) => async (database: Pool) => {
  const { rows } = await database.query(
    "select id from approvals where status = $1 order by created_at desc limit 1",
    [status],
  );
  return rows[0] && `/approvals/${rows[0].id}`;
};

/**
 * What an agent asks the owner, of this kind. A version without messages has
 * none. With `isNew`, it's about a plan that isn't in the queue yet: only such
 * a request is about a project with its repo, which come with a space between.
 */
const decision =
  (kind: string, isNew = false, status?: string) =>
  async (database: Pool) => {
    const { rows } = await database.query(
      "select id from decisions where kind = $1 and (about like '% %') = $2 and ($3::text is null or status = $3) order by created_at desc limit 1",
      [kind, isNew, status ?? null],
    );
    return rows[0] && `/approvals/${rows[0].id}`;
  };

/** The first preset that comes with the app. A version without presets fails to read it. */
async function preset(database: Pool) {
  const { rows } = await database.query(
    "select id from presets order by created_at limit 1",
  );
  return rows[0] && `/agents/presets/${rows[0].id}`;
}

/** Where the owner lets in an agent that asked from a machine. A version from before that has no such column. */
async function agentThatAsks(database: Pool) {
  const { rows } = await database.query(
    "select id from machine_requests where agent_name is not null order by created_at desc limit 1",
  );
  return rows[0] && `/agents/add/${rows[0].id}`;
}

/** A machine's own page, and the page of an agent on one. A version from before agents could sign in from a machine has neither. */
const withMachines = (path: string) => async (database: Pool) => {
  const { rows } = await database.query(
    "select 1 from information_schema.tables where table_name = 'agent_sign_ins'",
  );
  return rows[0] && path;
};
const machine = (name: string) =>
  withMachines(`/machines/one?${new URLSearchParams({ name })}`);

/** What belongs to a sign-in that counts as "Unnamed". A version from before that has no such column. */
const withUnnamed = (path: string) => async (database: Pool) => {
  const { rows } = await database.query(
    "select 1 from information_schema.columns where table_name = 'agent_sign_ins' and column_name = 'from_machine_id'",
  );
  return rows[0] && path;
};

/** Where the owner says what a machine's sign-in counts as, for the one that asks. */
async function machineThatAsks(database: Pool) {
  const { rows } = await database.query(
    "select id from machine_requests where status = 'waiting' order by created_at desc limit 1",
  );
  return rows[0] && `/device?request=${rows[0].id}`;
}

/** What the setup would do on Cloudflare, for the machine at home. */
async function setup(database: Pool) {
  const { rows } = await database.query(
    "select id from machines where revoked_at is null order by created_at limit 1",
  );
  return rows[0] && `/home-connection/cloudflare?machineId=${rows[0].id}`;
}

/** Use the site's own review link, which binds the exact two versions in the sample. */
const spec = (
  name: string,
  review = false,
): Pick<PagePlan, "path" | "resolve"> => ({
  path: review ? "/specs/diffs/[id]" : "/specs/[id]",
  async resolve({ database, specLinks }) {
    const file = `docs/specs/${name}.md`;
    const result = await database
      .query("select repo_id from repo_texts where path = $1", [file])
      .catch(() => undefined);
    const repo = result?.rows[0]?.repo_id;
    if (!repo) return;
    const links = await specLinks();
    if (!links) return `/specs/${repo}/${name}${review ? "?review=1" : ""}`;
    const key = Buffer.from(`${repo}/${file}`).toString("base64url");
    const href = links.find((href) =>
      review
        ? href.startsWith("/specs/diffs/") && href.endsWith(`-${key}`)
        : href === `/specs/${key}`,
    );
    if (!href)
      throw new Error(
        `Missing sample ${review ? "change" : "reader"} for ${file}`,
      );
    return href;
  },
});

/** The connectors with a page that's unlike the others', once they're connected. */
const CONNECTED = {
  Linear: "linear",
  GitHub: "github",
  Vercel: "vercel",
  Google: "google",
  Cloudflare: "cloudflare",
  UniFi: "unifi",
  "Home Assistant": "assistant",
  Sonos: "sonos",
};

/** The same, to connect them. */
const TO_CONNECT = {
  Clerk: "clerk",
  Linear: "linear",
  Google: "google",
  UniFi: "unifi",
  "T3 Code": "t3-code",
  Beszel: "beszel",
  "Home Assistant": "assistant",
};

export const PAGES: readonly PagePlan[] = [
  ...[
    { name: "Approvals", path: "/approvals" },
    { name: "Tasks", path: "/tasks" },
    { name: "Activity", path: "/activity" },
    { name: "Usage", path: "/usage" },
    { name: "Specs", path: "/specs" },
    { name: "Rules and skills", path: "/rules" },
    { name: "Connectors", path: "/connectors" },
    { name: "Add a connector", path: "/connectors/add" },
    { name: "Agents", path: "/agents" },
    { name: "Home Connection", path: "/home-connection" },
    { name: "Machines", path: "/machines" },
    { name: "Notifications", path: "/notifications" },
  ].map((page) => ({
    ...page,
    name: `${page.name}, before anything is set up`,
    state: "new" as const,
  })),
  {
    name: "A connector at home, before Home Connection is set up",
    path: "/connectors/unifi",
    state: "new",
  },
  { name: "Connect a machine", path: "/device", state: "new" },
  {
    name: "Connect a machine, with a code that nobody has",
    path: "/device?code=BCDF-GHJK",
    state: "new",
  },
  { name: "Sign in again", path: "/renew?failed=1", state: "new" },
  { name: "Not allowed", path: "/not-allowed", state: "new" },
  {
    ...{ name: "Not found", path: "/nothing/here", state: "new" },
    isNotFound: true,
  },
  { name: "Privacy", path: "/privacy", state: "new" },
  { name: "Terms", path: "/terms", state: "new" },

  ...Object.entries(TO_CONNECT).map(([label, service]) => ({
    name: `Connect ${label}`,
    path: `/connectors/${service}`,
    state: "home only" as const,
  })),
  {
    name: "Add a connector, with Home Connection",
    path: "/connectors/add",
    state: "home only",
  },

  { name: "Set up Home Connection", path: setup, state: "home only" },

  // First, because opening it is what gives the owner the presets.
  { name: "Agents", path: "/agents", state: "in use" },
  { name: "Connect an agent", path: "/agents/connect", state: "in use" },
  {
    name: "Failed agent sign-in",
    path: "/agents/failed?client=client-refused",
    state: "in use",
  },
  { name: "Usage", path: "/usage", state: "in use" },
  { name: "One agent", path: `/agents/${ASSISTANT}`, state: "in use" },
  {
    name: "Spotify API tools",
    path: `/agents/${ASSISTANT}/api/spotify`,
    state: "in use",
  },
  {
    name: "A Spotify API group",
    path: `/agents/${ASSISTANT}/api/spotify?group=spotify/playlists`,
    state: "in use",
  },
  {
    name: "One agent, for code",
    path: `/agents/${CODER}`,
    state: "in use",
  },
  {
    name: "Letting an agent in",
    path: `/agents/${NEWCOMER}`,
    state: "in use",
  },
  {
    name: "A preset changed before Allow",
    path: `/agents/${NEWCOMER}?problem=preset`,
    state: "in use",
  },
  {
    name: "A disconnected agent",
    path: `/agents/${FORMER}`,
    state: "in use",
  },
  {
    name: "Letting in an agent that asks from a machine",
    path: agentThatAsks,
    state: "in use",
  },
  {
    name: "An agent on a machine",
    path: withMachines(`/agents/${ON_SERVER}`),
    state: "in use",
  },
  {
    name: "An agent on a machine that's out",
    path: withMachines(`/agents/${OUT_OF_MACHINE}`),
    state: "in use",
  },
  { name: "A preset", path: preset, state: "in use" },
  { name: "A new preset", path: "/agents/presets/new", state: "in use" },
  { name: "Approvals", path: "/approvals", state: "in use" },
  { name: "Bulk plan withdrawal", path: "/approvals/bulk", state: "in use" },
  { name: "A request that waits", path: request("waiting"), state: "in use" },
  {
    name: "A service question after approval",
    path: async (database) => {
      const { rows } = await database.query(
        "select id from approvals where tool = 'google_gmail_send_message' and status = 'waiting' and encrypted_question is not null order by created_at desc limit 1",
      );
      return rows[0] && `/approvals/${rows[0].id}`;
    },
    state: "in use",
  },
  {
    name: "A Spotify API request that waits",
    path: async (database) => {
      const { rows } = await database.query(
        "select id from approvals where status = 'waiting' and tool like 'spotify_api_%' order by created_at desc limit 1",
      );
      return rows[0] && `/approvals/${rows[0].id}`;
    },
    state: "in use",
  },
  { name: "A request that's done", path: request("done"), state: "in use" },
  {
    name: "A worker question",
    path: decision("run-asks", false, "waiting"),
    state: "in use",
  },
  {
    name: "A worker answer receipt",
    path: decision("run-asks", false, "done"),
    state: "in use",
  },
  {
    name: "A worker update",
    path: async (database) =>
      (await decision("worker-update")(database)) ??
      decision("run-asks")(database),
    state: "in use",
  },
  {
    name: "A message update",
    path: async (database) => {
      const recorded = await decision("message-update")(database);
      if (recorded) return recorded;
      const { rows } = await database.query(
        "select id from decisions where kind = 'message-task' order by created_at asc limit 1",
      );
      return rows[0] && `/approvals/${rows[0].id}`;
    },
    state: "in use",
  },
  { name: "Tasks", path: "/tasks", state: "in use" },
  { name: "A paused task", path: decision("task-paused"), state: "in use" },
  { name: "Queue settings", path: "/tasks/settings", state: "in use" },
  {
    name: "A task",
    path: async (database) => {
      const { rows } = await database.query(
        "select 1 from information_schema.columns where table_name = 'tasks' and column_name = 'start_now'",
      );
      return rows.length > 0 ? "/tasks/ENG-104" : undefined;
    },
    state: "in use",
  },
  {
    name: "A finished task",
    path: async (database) => {
      const { rows } = await database.query(
        "select task from runs where worker_run like '%/sample-phone-retry'",
      );
      return rows[0] && `/tasks/${rows[0].task}`;
    },
    state: "in use",
  },
  {
    name: "A plan that waits to start",
    path: decision("start-plan", false, "waiting"),
    state: "in use",
  },
  {
    name: "A superseded plan request",
    path: decision("start-plan", false, "withdrawn"),
    state: "in use",
  },
  {
    name: "A plan that isn't in the queue yet",
    path: decision("start-plan", true),
    state: "in use",
  },
  {
    name: "A pull request that was read twice",
    path: decision("read-twice"),
    state: "in use",
  },
  {
    name: "A plan that's paused after a merge",
    path: decision("plan-paused"),
    state: "in use",
  },
  {
    name: "A merge that's yours",
    path: decision("merge-yourself"),
    state: "in use",
  },
  {
    name: "A task that waits",
    path: decision("message-task"),
    state: "in use",
  },
  {
    name: "A question that waits",
    path: decision("message-question", false, "waiting"),
    state: "in use",
  },
  {
    name: "An answer for the owner",
    path: async (database) => {
      const known = await database.query(
        "select to_regclass('approval_answers') as answers",
      );
      if (!known.rows[0].answers) return undefined;
      const { rows } = await database.query(
        "select item_id from approval_answers order by answered_at desc limit 1",
      );
      return rows[0] && `/approvals/${rows[0].item_id}`;
    },
    state: "in use",
  },
  { name: "Activity", path: "/activity", state: "in use" },
  {
    name: "Activity call detail",
    path: `/activity/${FAILED_CALL}`,
    state: "in use",
  },
  {
    name: "Activity answered question",
    path: async (database) => {
      const { rows } = await database.query(
        "select activity_id from approval_answers join decisions on decisions.id::text = approval_answers.item_id where kind = 'message-question' order by answered_at desc limit 1",
      );
      return rows[0] && `/activity/${rows[0].activity_id}`;
    },
    state: "in use",
  },
  {
    name: "Activity, only agents",
    path: "/activity?via=mcp",
    state: "in use",
  },
  { name: "Specs", path: "/specs", state: "in use" },
  { name: "Rules and skills", path: "/rules", state: "in use" },
  { name: "Specs, changes", path: "/specs?view=changes", state: "in use" },
  { name: "Specs, searched", path: "/specs?q=nightly", state: "in use" },
  { name: "A spec", ...spec("alerts"), state: "in use" },
  { name: "Queue spec reader", ...spec("queue"), state: "in use" },
  {
    name: "A spec that changed in the repo",
    ...spec("backups", true),
    state: "in use",
  },
  {
    name: "A spec that's new in the repo",
    ...spec("watering", true),
    state: "in use",
  },
  { name: "Connectors", path: "/connectors", state: "in use" },
  { name: "Add a connector", path: "/connectors/add", state: "in use" },
  ...Object.entries(CONNECTED).map(([label, service]) => ({
    name: `${label}, connected`,
    path: `/connectors/${service}`,
    state: "in use" as const,
  })),
  { name: "Home Connection", path: "/home-connection", state: "in use" },
  { name: "Machines", path: "/machines", state: "in use" },
  {
    name: "A cordoned T3 Code machine",
    path: withMachines(
      `/machines/one?${new URLSearchParams({ name: "workshop", environment: ENVIRONMENT })}`,
    ),
    state: "in use",
  },
  {
    name: "A machine whose agents are apart",
    path: machine("little-server"),
    state: "in use",
  },
  {
    name: "A machine where an agent can read the owner's sign-in",
    path: machine("laptop"),
    state: "in use",
  },
  {
    name: "A machine with only the owner on it",
    path: machine("desktop"),
    state: "in use",
  },
  {
    name: "A machine where nothing counts as the owner",
    path: withUnnamed(
      `/machines/one?${new URLSearchParams({ name: "studio" })}`,
    ),
    state: "in use",
  },
  {
    name: "What changes before a machine is guarded",
    path: withUnnamed(
      `/machines/one/guard?${new URLSearchParams({ name: "laptop" })}`,
    ),
    state: "in use",
  },
  {
    name: "The agent that a machine's own sign-in counts as",
    path: withUnnamed(`/agents/${UNNAMED}`),
    state: "in use",
  },
  {
    name: "A machine that asks what its sign-in counts as",
    path: machineThatAsks,
    state: "in use",
  },
  { name: "Notifications", path: "/notifications", state: "in use" },
  {
    name: "Notifications, delivery failures",
    path: "/notifications?outcome=Any+failure",
    state: "in use",
  },
  {
    name: "Notification detail",
    path: `/notifications/${SAMPLE_NOTIFICATION}`,
    state: "in use",
  },
  {
    name: "Devices & sound",
    path: "/notifications/settings",
    state: "in use",
  },

  {
    name: "Connectors, with some that don't work",
    path: "/connectors",
    state: "connectors need attention",
  },
  {
    name: "GitHub, permission impact",
    path: "/connectors/github",
    state: "connectors need attention",
  },
  {
    name: "A connector that was signed out",
    path: "/connectors/linear",
    state: "in trouble",
  },
  {
    name: "A connector at home that can't be reached",
    path: "/connectors/unifi",
    state: "in trouble",
  },
  {
    name: "Home Connection, offline",
    path: "/home-connection",
    state: "in trouble",
  },
];
