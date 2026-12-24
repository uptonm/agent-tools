import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type HomeBoxStatus,
  homeBoxPathOf,
  newMachineSchema,
  sealRequest,
} from "@agent-tools/internal";
import { digestOf } from "../../cli-releases";

type Machine = {
  id: string;
  name: string;
  code: string;
  state: "waiting" | "connected" | "revoked";
};

/** A code as the hosted app makes them, such as BCDF-GHJK. */
const makeCode = () =>
  Array.from(randomBytes(8), (byte) => "BCDFGHJKLMNPQRST"[byte % 16])
    .join("")
    .replace(/(?=.{4}$)/, "-");

/**
 * Everything outside the virtual machine that `home-connection` talks to: the
 * hosted app, and Cloudflare's package server with its real files. All on this
 * machine, and the VM only gets there through SSH.
 */
export async function startStandIn(options: {
  /** A CLI for each release number. */
  releases: Map<number, string>;
  packages: string;
  /** Where the VM's `serve` can be reached from here. */
  servePort: number;
}) {
  const folder = await mkdtemp(join(tmpdir(), "agent-tools-vm-"));
  /** By their token's hash, as in the hosted app's database. */
  const machines = new Map<string, Machine>();
  /** Every token that a machine has shown so far. */
  const tokens = new Set<string>();
  const state = {
    newest: Math.min(...options.releases.keys()),
    /** The machine that the owner chose, and what opens its requests. */
    chosen: undefined as { id: string; token: string } | undefined,
    cloudflare: "works" as "works" | "down",
    app: "works" as "works" | "down",
    /** Each path that was asked for, with the token's machine. */
    asked: [] as string[],
  };

  const machineOf = (request: Request) => {
    const token = request.headers.get("authorization")?.replace("Bearer ", "");
    if (!token) return undefined;
    tokens.add(token);
    return machines.get(createHash("sha256").update(token).digest("hex"));
  };
  const guarded =
    (answer: (machine: Machine, request: Request) => unknown) =>
    async (request: Request) => {
      if (state.app === "down") return new Response("", { status: 503 });
      const found = machineOf(request);
      const machine = found?.state === "connected" ? found : undefined;
      state.asked.push(`${new URL(request.url).pathname} ${machine?.name}`);
      return machine
        ? Response.json(await answer(machine, request))
        : new Response("Signed out", { status: 401 });
    };

  /** Really asks the `serve` in the VM, as the hosted app does through the tunnel. */
  async function status(you: HomeBoxStatus["you"]): Promise<HomeBoxStatus> {
    const { chosen } = state;
    if (!chosen) return { you, state: "not-set-up" };
    const { name = "" } =
      [...machines.values()].find(({ id }) => id === chosen.id) ?? {};
    const machine = { id: chosen.id, name };
    const { body, openReply } = sealRequest(chosen.token, { kind: "hello" });
    const url = `http://127.0.0.1:${options.servePort}${homeBoxPathOf({ kind: "hello" })}`;
    const text = await fetch(url, { method: "POST", body })
      .then((response) => response.text())
      .catch(() => "");
    let reply: unknown;
    try {
      reply = openReply(text);
    } catch {}
    return reply
      ? { you, state: "online", machine, isOutdated: false }
      : {
          you,
          state: "offline",
          machine,
          message: `Stand-in: no answer (${text}).`,
        };
  }

  const app = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    routes: {
      "/api/machines": {
        async POST(request) {
          const { tokenHash, name } = newMachineSchema.parse(
            await request.json(),
          );
          const code = makeCode();
          const id = randomUUID();
          machines.set(tokenHash, { id, name, code, state: "waiting" });
          return Response.json({ code });
        },
        GET(request) {
          const { state: answer = "expired" } = machineOf(request) ?? {};
          return Response.json({ answer });
        },
      },
      "/api/cli/release": {
        GET: guarded(() => ({ ok: true, output: { release: state.newest } })),
        POST: guarded(async (_, request) => {
          const file = options.releases.get(state.newest) ?? "";
          const sha256 = (await digestOf(file)).replace("sha256:", "");
          const { origin } = new URL(request.url);
          const url = `${origin}/download/${state.newest}`;
          return { ok: true, output: { release: state.newest, sha256, url } };
        }),
      },
      "/download/:release": ({ params }) =>
        new Response(
          Bun.file(options.releases.get(Number(params.release)) ?? ""),
        ),
      "/api/home-box/status": guarded(({ id, name }) => status({ id, name })),
      "/api/home-box/token": {
        POST: guarded(({ id }) =>
          state.chosen?.id === id
            ? { token: state.chosen.token, tunnelToken: null }
            : { token: null },
        ),
      },
    },
    fetch: () => new Response("Not found", { status: 404 }),
  });

  const [key, cert] = [
    join(folder, "pkg-key.pem"),
    join(folder, "pkg-cert.pem"),
  ];
  const made = Bun.spawnSync([
    ...[
      "openssl",
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "2",
    ],
    ...["-subj", "/CN=pkg.cloudflare.com", "-keyout", key, "-out", cert],
    ...["-addext", "subjectAltName=DNS:pkg.cloudflare.com"],
  ]);
  if (made.exitCode !== 0) throw new Error(made.stderr.toString());
  const cloudflare = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    tls: { key: Bun.file(key), cert: Bun.file(cert) },
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (state.cloudflare === "down") return new Response("", { status: 503 });
      const file = Bun.file(join(options.packages, pathname));
      return (await file.exists())
        ? new Response(file)
        : new Response("Not found", { status: 404 });
    },
  });

  return {
    state,
    ports: {
      app: app.port,
      cloudflare: cloudflare.port,
    },
    certificate: cert,
    /** What the owner does on the page that the link opens. */
    connect(code: string) {
      const machine = [...machines.values()].find((each) => each.code === code);
      if (!machine) throw new Error(`No machine asks with the code ${code}.`);
      machine.state = "connected";
    },
    /** What the owner does on the Home Connection page. */
    choose(name: string) {
      const machine = [...machines.values()].findLast(
        (each) => each.name === name && each.state === "connected",
      );
      if (!machine) throw new Error(`There's no machine ${name}.`);
      state.chosen = {
        id: machine.id,
        token: `ahb_${randomBytes(32).toString("base64url")}`,
      };
    },
    /** What the owner does on the Machines page. */
    revoke(name: string) {
      for (const machine of machines.values()) {
        if (machine.name === name) machine.state = "revoked";
      }
    },
    /** Every secret so far, to look for where none may be. */
    secrets: () => [...tokens, ...(state.chosen ? [state.chosen.token] : [])],
    async stop() {
      await Promise.all([app.stop(true), cloudflare.stop(true)]);
    },
  };
}
export type StandIn = Awaited<ReturnType<typeof startStandIn>>;
