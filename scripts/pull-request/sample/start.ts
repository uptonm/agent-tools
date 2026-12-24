import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import { Pool } from "pg";
import { startServe } from "../../../tests/cli-binary";
import { createClients } from "../../../tests/clients";
import { appsOfCases, CONNECTOR_CASES } from "../../../tests/connector-cases";
import { OWNER } from "../../../tests/fake-clerk";
import { clockSettings, useClock } from "../../../tests/fake-clock";
import { startFakeCloudflare } from "../../../tests/fake-cloudflare";
import { CLOUDFLARE_CLIENT } from "../../../tests/fake-cloudflare-server";
import { PERMISSIONS } from "../../../tests/fake-github-server";
import { approve, GOOGLE_CLIENT } from "../../../tests/fake-google-sign-in";
import { LINEAR_APP } from "../../../tests/fake-linear-sign-in";
import { HOME_LAB_CASES } from "../../../tests/home-lab-cases";
import { startLocalStack } from "../../../tests/local-stack";
import { freePort } from "../../../tests/postgres";
import { fillWithData } from "./data";

/**
 * Runs one version of Agent Tools, built, on the fakes that the tests use.
 * Whatever a page or a command then shows comes from them, and never from an
 * account.
 */

/** Every version starts at this moment. */
const STARTS_AT = Date.parse("2027-01-14T15:20:00Z");
/** So slow that all of it happens within seconds, however long it really takes. */
const SLOWER = 50;
const FAKE_CLOCK = join(import.meta.dir, "../../../tests/fake-clock.ts");

/** Its lock on Cloudflare, as the fake there knows it. */
const LOCK = { accessId: "first.access", accessSecret: "first-secret" };

/**
 * The site before anybody used it, with only Home Connection set up, after some
 * weeks of use, and when things went wrong.
 */
export const STATES = ["new", "home only", "in use", "in trouble"] as const;
export type State = (typeof STATES)[number];

const labelOf = (service: string) =>
  connectors.find((each) => each.service === service)?.label ?? service;

export type Sample = Awaited<ReturnType<typeof startSample>>;

export async function startSample(repo: string) {
  const clock = { shows: STARTS_AT, from: Date.now(), slower: SLOWER };
  useClock(clock);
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
  await stack.deploy({
    ...appsOfCases(),
    linear: LINEAR_APP,
    google: GOOGLE_CLIENT,
    cloudflare: CLOUDFLARE_CLIENT,
    github: { appId: String(github.id), privateKey: pem },
  });
  const clients = await createClients(stack, repo);
  const database = new Pool({ connectionString: stack.databaseUrl });
  const newBrowser = () => clients.createBrowser(OWNER);
  const stops: (() => unknown)[] = [];

  /** What didn't work in this version, so that nobody takes it for a difference. */
  const problems: string[] = [];
  async function attempt(what: string, work: () => Promise<unknown>) {
    try {
      await work();
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      problems.push(`${what}: ${why}`);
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
      if (later) await clients.saveSettings(browser, service, later);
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
  }

  let tunnel: ReturnType<typeof startFakeCloudflare> | undefined;
  const connectDevice = async (service: string) => {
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
    const serve = await startServe(clients.cli, { home: box.home, port, env });
    stops.push(serve.stop, tunnel.stop);
    const { rows } = await database.query("select id from machines");
    await newBrowser().submit("/home-connection", "Check and save", {
      machineId: rows[0].id,
      address: tunnel.address,
      ...LOCK,
      accessExpiresOn: "2027-12-24",
    });
    // It looks for speakers whenever a page asks how it's doing.
    await connectDevice("sonos");
  }

  /** Each goes on from the one before. */
  const states: Record<State, () => Promise<void>> = {
    async new() {},
    "home only": () => attempt("Setting up Home Connection", connectHome),
    async "in use"() {
      for (const { service } of HOME_LAB_CASES) {
        if (service !== "sonos") await connectDevice(service);
      }
      await connectOnline();
      await attempt("Adding the sample data", () =>
        fillWithData({ repo, database, clients, stack }),
      );
    },
    async "in trouble"() {
      if (tunnel) tunnel.state.tunnel = "down";
      await database.query(
        "update home_boxes set last_seen_at = now() - interval '12 minutes'",
      );
      await database.query("delete from connections where service = 'linear'");
      await clients.connectLinear(newBrowser(), { isRemoved: true });
    },
  };

  /** Puts right what the last state broke. */
  async function repair() {
    if (tunnel) tunnel.state.tunnel = "up";
    await database.query("delete from connections where service = 'linear'");
    await clients.connectLinear(newBrowser());
  }

  return {
    app: stack.app,
    cookies: stack.clerk.sessionCookies(OWNER),
    clock,
    database,
    states,
    problems,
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
