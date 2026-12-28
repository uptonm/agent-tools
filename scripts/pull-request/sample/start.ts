import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import { Pool } from "pg";
import { buildEditedCli, startServe } from "../../../tests/cli-binary";
import { createClients } from "../../../tests/clients";
import { appsOfCases, CONNECTOR_CASES } from "../../../tests/connector-cases";
import {
  BESZEL_EMAIL,
  BESZEL_PASSWORD,
  startFakeBeszel,
} from "../../../tests/fake-beszel";
import { OWNER } from "../../../tests/fake-clerk";
import {
  type Clock,
  clockSettings,
  useClock as installClock,
} from "../../../tests/fake-clock";
import { startFakeCloudflare } from "../../../tests/fake-cloudflare";
import { CLOUDFLARE_CLIENT } from "../../../tests/fake-cloudflare-server";
import { PERMISSIONS } from "../../../tests/fake-github-server";
import { approve, GOOGLE_CLIENT } from "../../../tests/fake-google-sign-in";
import { LINEAR_APP } from "../../../tests/fake-linear-sign-in";
import { makePushKeys } from "../../../tests/fake-push-server";
import { T3_CODE_ADDRESS } from "../../../tests/fake-t3-code";
import { HOME_LAB_CASES } from "../../../tests/home-lab-cases";
import { startLocalStack, toSettings } from "../../../tests/local-stack";
import { freePort } from "../../../tests/postgres";
import { withoutPaths } from "../chance";
import { CLOCK } from "./clock";
import {
  ASSISTANT,
  CODER,
  callAs,
  fillWithData,
  notificationHistory,
  samplePlanLimits,
  sampleUsageHistory,
} from "./data";
import type { State } from "./states";
import { addTasks, machineHistory } from "./tasks";

/**
 * Runs one version of Agent Tools, built, on the fakes that the tests use.
 * Whatever a page or a command then shows comes from them, and never from an
 * account.
 */

const FAKE_CLOCK = join(import.meta.dir, "../../../tests/fake-clock.ts");

/**
 * `serve` asks for its token once a second at most, and the setup waits for
 * that. So it gets a clock of the usual speed until it's set up.
 */
const usualClock = () => ({
  shows: Date.now(),
  from: performance.timeOrigin + performance.now(),
  slower: 1,
});
/** Later it needs the same one as the site, or it takes a request for an old one. It refuses everything from its first two seconds, so it's almost that far behind. */

/** Its lock on Cloudflare, as the fake there knows it. */
const LOCK = { accessId: "first.access", accessSecret: "first-secret" };

const labelOf = (service: string) =>
  connectors.find((each) => each.service === service)?.label ?? service;

export type Sample = Awaited<ReturnType<typeof startSample>>;

export async function startSample(
  repo: string,
  { realTime = false, olderHomeCli = false } = {},
) {
  const clock = { ...CLOCK, slower: realTime ? 1 : CLOCK.slower };
  installClock(clock);
  const serveClock = { ...clock, shows: clock.shows - 1_900 };
  /** The compiled CLI is Bun, which takes its flags from here. */
  const env = {
    BUN_OPTIONS: `--preload=${FAKE_CLOCK}`,
    ...clockSettings(clock),
  };
  const stack = await startLocalStack({}, { repo, clock });
  const { app: github, pem } = stack.github.register({
    permissions: PERMISSIONS,
  });
  github.isInstalled = true;
  await stack.changeSettings({
    ...toSettings({
      ...appsOfCases(),
      linear: LINEAR_APP,
      google: GOOGLE_CLIENT,
      cloudflare: CLOUDFLARE_CLIENT,
      github: { appId: String(github.id), privateKey: pem },
    }),
    // Without them, there's no page about notifications.
    ...makePushKeys(),
  });
  const clients = await createClients(stack, repo);
  const database = new Pool({ connectionString: stack.databaseUrl });
  const newBrowser = () => clients.createBrowser(OWNER);
  const stops: (() => unknown)[] = [];

  /** What didn't work in this version, so that nobody takes it for a difference. */
  const problems: string[] = [];
  /** What the made-up data has, and this version's tables don't. */
  const unfit = new Set<string>();
  let pendingUsageSources = 0;
  async function attempt(what: string, work: () => Promise<unknown>) {
    try {
      await work();
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      // It may have a whole page in it.
      const text = why.replaceAll(
        /<(script|style)[\s\S]*?<\/\1>|<[^>]*>|\s+/g,
        " ",
      );
      const line = withoutPaths(text).replaceAll(/ +/g, " ");
      problems.push(`${what}: ${line.slice(0, 300)}`);
    }
  }

  /** Connects a service as somebody does in a browser. */
  const connect = ({
    service,
    fields,
    later,
    connect: way,
  }: Pick<
    (typeof CONNECTOR_CASES)[number],
    "service" | "fields" | "later" | "connect"
  >) =>
    attempt(`Connecting ${labelOf(service)}`, async () => {
      const browser = newBrowser();
      if (fields) await clients.saveSettings(browser, service, fields);
      if (way) {
        const page = await clients.pressConnect(browser, labelOf(service));
        await clients.comeBack(browser, service, way.approve(page));
      }
      // All of them, because an older version may want them at once.
      if (later)
        await clients.saveSettings(browser, service, { ...fields, ...later });
    });

  async function connectOnline() {
    for (const each of CONNECTOR_CASES) await connect(each);
    await attempt("Connecting GitHub", () =>
      clients.pressConnect(newBrowser(), "GitHub"),
    );
    await attempt("Connecting Google", () =>
      clients.connect(
        newBrowser(),
        "Google",
        ({ href }) => new URL(approve(href)),
      ),
    );
    await attempt("Connecting Cloudflare", () =>
      clients.connect(newBrowser(), "Cloudflare", stack.cloudflare.approve),
    );
    const { approve: approveT3Code } = stack.t3Code;
    const fields: Record<string, string> = { address: T3_CODE_ADDRESS };
    if (existsSync(join(repo, "apps/mcp/app/(modules)/usage/page.tsx"))) {
      const usage = createServer((client) => {
        client.on("error", () => client.destroy());
        // As with the relay, readers of plan limits send no request.
        const timer = setTimeout(() => {
          client.end(JSON.stringify(samplePlanLimits(clock.shows)));
        }, 250);
        client.on("close", () => clearTimeout(timer));
        let request = "";
        client.on("data", (chunk) => {
          request += chunk.toString();
          if (request === "history 7\n" || request === "history 30\n") {
            clearTimeout(timer);
            const days = request === "history 7\n" ? 7 : 30;
            const result = sampleUsageHistory(clock.shows, days);
            if (result.status !== "unavailable" && pendingUsageSources > 0) {
              result.snapshot.pendingAccess = pendingUsageSources;
              result.snapshot.readAt = new Date(Date.now()).toISOString();
            }
            client.end(JSON.stringify(result));
          }
        });
      });
      const port = await freePort();
      await new Promise<void>((resolve, reject) => {
        usage.once("error", reject);
        usage.listen(port, "127.0.0.1", resolve);
      });
      stops.push(() => usage.close());
      fields.usageAddress = `127.0.0.1:${port}`;
    }
    await connect({
      service: "t3-code",
      fields,
      connect: {
        approve: (page) => Object.fromEntries(approveT3Code(page).searchParams),
      },
    });
  }

  let tunnel: ReturnType<typeof startFakeCloudflare> | undefined;
  const homeRequests: string[] = [];

  async function addHomeRequests() {
    const calls = [
      { tool: "sonos_pause", input: { room: "Kitchen" } },
      {
        tool: "assistant_trigger_automation",
        input: { entity: "automation.morning" },
      },
    ];
    for (const { tool, input } of calls) {
      await database.query(
        "insert into agent_tools (agent_id, tool, setting) values ($1, $2, 'ask')",
        [ASSISTANT, tool],
      );
      try {
        const { text } = await callAs({ clients, stack }, ASSISTANT, tool, {
          ...input,
          confirm: true,
        });
        const [id] = text.match(/[0-9a-f-]{36}/) ?? [];
        if (!id) throw new Error(`${tool} didn't ask: ${text}`);
        homeRequests.push(id);
      } finally {
        await database.query(
          "delete from agent_tools where agent_id = $1 and tool = $2",
          [ASSISTANT, tool],
        );
      }
    }
  }

  const connectDevice = async (service: string) => {
    if (service === "beszel") {
      const { address, stop } = startFakeBeszel(undefined, machineHistory);
      stops.push(stop);
      await connect({
        service,
        fields: { address, email: BESZEL_EMAIL, password: BESZEL_PASSWORD },
      });
      return;
    }
    const device = HOME_LAB_CASES.find((each) => each.service === service);
    const started = await device?.start();
    if (!started) return;
    stops.push(started.stop);
    await connect({ service, ...started });
  };

  /** The machine at home with the real `serve`, behind a tunnel. */
  async function connectHome() {
    const port = await freePort();
    tunnel = startFakeCloudflare(port);
    const box = await clients.createSignedInMachine({ env });
    const start = (clock: Clock, cli = clients.cli) =>
      startServe(cli, {
        ...{ home: box.home, port },
        env: { ...env, ...clockSettings(clock) },
      });
    const first = await start(usualClock());
    stops.push(tunnel.stop, first.stop);
    const { rows } = await database.query("select id from machines");
    await newBrowser().submit("/home-connection", "Check and save", {
      machineId: rows[0].id,
      address: tunnel.address,
      ...LOCK,
      accessExpiresOn: "2027-12-24",
    });
    await first.stop();
    const cli = olderHomeCli
      ? await buildEditedCli(stack.folder, async (copy) => {
          await Bun.write(
            join(copy, "apps/cli/serve/code-id.ts"),
            'export const codeId = "sample-older-cli";\n',
          );
        })
      : clients.cli;
    const serve = await start(serveClock, cli);
    stops.push(serve.stop);
    // It looks for speakers whenever a page asks how it's doing.
    await connectDevice("sonos");
  }

  /** A day of synthetic checks, with one past outage and an optional outage in progress. */
  async function connectionHistory(offline = false) {
    const { rowCount } = await database.query(`
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'home_boxes' and column_name = 'health'
    `);
    if (!rowCount) return;
    const minute = 60_000;
    const now = Date.now();
    const from = now - 1440 * minute;
    const outage = now - 18 * minute;
    const stoppedAt = from + 1002 * minute;
    const recoveredAt = from + 1010 * minute;
    const recent = [
      { at: stoppedAt, online: false },
      { at: recoveredAt, online: true },
    ];
    const checks = Array.from(
      { length: 97 },
      (_, index) => from + index * 15 * minute,
    )
      .filter((at) => at < (offline ? outage : now))
      .filter((at) => at < stoppedAt || at > recoveredAt)
      .map((at) => ({ at, online: true }));
    if (offline) recent.push({ at: outage, online: false });
    let last: { online: boolean; since: number } | undefined;
    const observations = [...checks, ...recent]
      .sort((a, b) => a.at - b.at)
      .map((check) => {
        const since = last?.online === check.online ? last.since : check.at;
        last = { online: check.online, since };
        return { ...check, since };
      });
    const lastHandshakeAt =
      observations.findLast(({ online }) => online)?.at ?? now;
    await database.query(
      `update home_boxes set health = $1, last_seen_at = $2, health_checked_at = $3, access_expires_on = $4, token_saved_at = $5`,
      [
        { observations, lastHandshakeAt },
        new Date(lastHandshakeAt),
        new Date(now),
        new Date(now + 24 * 1440 * minute).toISOString().slice(0, 10),
        new Date(from - 11 * 1440 * minute),
      ],
    );
    await database.query(
      "update machines set name = 'Studio server' where id in (select machine_id from home_boxes)",
    );
  }

  const states: Record<State, () => Promise<void>> = {
    async new() {},
    "home only": () => attempt("Setting up Home Connection", connectHome),
    async "in use"() {
      for (const { service } of HOME_LAB_CASES) {
        if (service !== "sonos") await connectDevice(service);
      }
      await connectOnline();
      await attempt("Adding the sample data", () =>
        fillWithData({ repo, database, clients, stack, unfit }),
      );
      await attempt("Adding the tasks", () =>
        addTasks({ repo, database, clients, stack, unfit }),
      );
      await attempt("Adding connection history", () => connectionHistory());
      await attempt("Adding notification history", () =>
        notificationHistory({ repo, database, clients, stack, unfit }),
      );
    },
    async "connectors need attention"() {
      await attempt("Adding requests for local tools", addHomeRequests);
      if (tunnel) tunnel.state.tunnel = "down";
      await database.query(
        "update home_boxes set last_seen_at = now() - interval '12 minutes'",
      );
      await attempt("Adding the current connection outage", () =>
        connectionHistory(true),
      );
      github.permissions = { ...PERMISSIONS, actions: "read" };
      github.requestedPermissions = { ...PERMISSIONS, deployments: "read" };
      await database.query(
        "update agents set returns_to = case when id = $1 then 'https://grok.com/' else 'https://claude.ai/' end where id in ($1, $2)",
        [CODER, ASSISTANT],
      );
      await database.query(
        "insert into agent_tools (agent_id, tool, setting, since) values ($1, 'github_api_repos_list_deployments', 'allow', 1)",
        [CODER],
      );
      await database.query(
        `insert into activity (user_id, agent_id, tool, via, error_code, error_message, duration_ms, created_at) values
        ($1, $2, 'github_rerun_workflow', 'mcp', 'missing_key', 'The GitHub App is missing a permission: Actions (write).', 120, $3::timestamptz - interval '1 minute'),
        ($1, $2, 'linear_list_issues', 'mcp', null, null, 96, $3::timestamptz - interval '2 minutes'),
        ($1, $2, 'github_api_repos_list_deployments', 'mcp', 'missing_key', 'The GitHub App is missing a permission: Deployments (read).', 134, $3::timestamptz - interval '1 minute 15 seconds'),
        ($1, $2, 'github_get_pr', 'mcp', null, null, 115, $3::timestamptz - interval '1 minute 30 seconds'),
        ($1, $4, 'assistant_get_state', 'mcp', 'home_box_offline', null, 85, $3::timestamptz - interval '5 minutes'),
        ($1, $2, 'github_get_file', 'mcp', null, null, 140, $3::timestamptz - interval '1 minute 45 seconds')`,
        [OWNER, CODER, new Date(clock.shows), ASSISTANT],
      );
    },
    async "in trouble"() {
      await database.query("delete from connections where service = 'linear'");
      await clients.connectLinear(newBrowser(), { isRemoved: true });
    },
  };

  /** Puts right what the last state broke. */
  async function repair() {
    if (tunnel) tunnel.state.tunnel = "up";
    github.permissions = PERMISSIONS;
    delete github.requestedPermissions;
    await database.query("delete from approvals where id = any($1::uuid[])", [
      homeRequests,
    ]);
    homeRequests.length = 0;
    await attempt("Restoring connection history", () => connectionHistory());
    await database.query("delete from connections where service = 'linear'");
    await clients.connectLinear(newBrowser());
  }

  // Both lists are rendered together. The diff URLs change with each sample's commits.
  const hasDiffs = existsSync(
    join(repo, "apps/mcp/app/(modules)/specs/diffs/[id]/page.tsx"),
  );
  let links: Promise<string[]> | undefined;
  async function specLinks() {
    if (!hasDiffs) return;
    links ??= newBrowser()
      .open("/specs?view=changes")
      .then(async (page) => {
        const html = await page.text();
        return Array.from(
          html.matchAll(
            /href="(\/specs\/(?:diffs\/[a-f0-9]{64}-)?[A-Za-z0-9_-]+)"/g,
          ),
          (match) => match[1] as string,
        );
      });
    return links;
  }

  return {
    app: stack.app,
    specLinks,
    clock,
    cookies: stack.clerk.sessionCookies(OWNER),
    /** Where the site sends a browser that isn't signed in. */
    signInPage: stack.clerk.env.NEXT_PUBLIC_CLERK_SIGN_IN_URL,
    database,
    states,
    problems,
    unfit,
    homeOnline(online: boolean) {
      if (!tunnel) throw new Error("The sample tunnel has not been set up.");
      tunnel.state.tunnel = online ? "up" : "down";
    },
    usagePending(sources: number) {
      pendingUsageSources = sources;
    },
    pushSpec(path: string, words: string) {
      const target = stack.github.repos.find("example/basement");
      if (!target)
        throw new Error("The sample specs repo has not been set up.");
      target.push({ [path]: words }, { at: new Date(Date.now()) });
    },
    sendMessage: (text: string) =>
      callAs({ clients, stack }, CODER, "messages_ask_owner", {
        text,
        answers: "Yes\nNo",
        confirm: true,
      }),
    repair: () => attempt("Putting it right again", repair),
    /** A machine of the owner's, to run the CLI on. */
    signInMachine: () => clients.createSignedInMachine({ env }),
    async stop() {
      for (const stop of stops.reverse()) await stop();
      await database.end();
      await stack.stop();
    },
  };
}
