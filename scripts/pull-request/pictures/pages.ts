import type { Pool } from "pg";
import { ASSISTANT, CODER, FORMER, NEWCOMER } from "../sample/data";
import type { State } from "../sample/states";

/** Every page that's compared. A new page of the app gets a line here, and a test says so if it doesn't. */
export interface PagePlan {
  /** What it's called in the pull request. */
  name: string;
  /** Undefined when this version has no such page. */
  path: string | ((database: Pool) => Promise<string | undefined>);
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
  (kind: string, isNew = false) =>
  async (database: Pool) => {
    const { rows } = await database.query(
      "select id from decisions where kind = $1 and (about like '% %') = $2 order by created_at desc limit 1",
      [kind, isNew],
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

/** What the setup would do on Cloudflare, for the machine at home. */
async function setup(database: Pool) {
  const { rows } = await database.query(
    "select id from machines where revoked_at is null order by created_at limit 1",
  );
  return rows[0] && `/home-connection/cloudflare?machineId=${rows[0].id}`;
}

/** The page of an invented spec. A version without that table fails to read it. */
const spec = (name: string) => async (database: Pool) => {
  const { rows } = await database.query(
    "select repo_id from repo_texts where path = $1",
    [`docs/specs/${name}.md`],
  );
  return rows[0] && `/specs/${rows[0].repo_id}/${name}`;
};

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
    { name: "Specs", path: "/specs" },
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
    name: "A disconnected agent",
    path: `/agents/${FORMER}`,
    state: "in use",
  },
  { name: "A preset", path: preset, state: "in use" },
  { name: "A new preset", path: "/agents/presets/new", state: "in use" },
  { name: "Approvals", path: "/approvals", state: "in use" },
  { name: "A request that waits", path: request("waiting"), state: "in use" },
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
  { name: "Tasks", path: "/tasks", state: "in use" },
  {
    name: "A plan that waits to start",
    path: decision("start-plan"),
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
    path: decision("message-question"),
    state: "in use",
  },
  { name: "Activity", path: "/activity", state: "in use" },
  {
    name: "Activity, only agents",
    path: "/activity?via=mcp",
    state: "in use",
  },
  { name: "Specs", path: "/specs", state: "in use" },
  { name: "Specs, searched", path: "/specs?q=nightly", state: "in use" },
  { name: "A spec", path: spec("alerts"), state: "in use" },
  {
    name: "A spec that changed in the repo",
    path: spec("backups"),
    state: "in use",
  },
  {
    name: "A spec that's new in the repo",
    path: spec("watering"),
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
  { name: "Notifications", path: "/notifications", state: "in use" },

  {
    name: "Connectors, with some that don't work",
    path: "/connectors",
    state: "in trouble",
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
