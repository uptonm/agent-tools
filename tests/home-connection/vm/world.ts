import { join } from "node:path";
import { freePort } from "../../postgres";
import { type Arch, type Machine, startMachine, USER } from "./machine";
import { type StandIn, startStandIn } from "./stand-in";

export const COMMAND = "~/.local/bin/agent-tools home-connection";
export const SERVICE_MACHINE = "home-server (Home Connection)";

/**
 * Every file that an installation could touch, with its owner and rights. Not
 * the timer that Debian's apt-listchanges switches off by itself, some minutes
 * in, and not what Ubuntu keeps for itself after each `apt update`.
 */
export const listFiles = (machine: Machine) =>
  machine.root(
    `find /etc /usr/local /usr/bin /usr/share/keyrings /var/lib /home /opt -xdev \\
      \\( -path /var/lib/systemd -o -path /var/lib/dpkg -o -path /var/lib/apt \\
      -o -path /var/lib/cloud -o -path /home/mike -o -path /var/lib/private \\
      -o -path /var/lib/swcatalog -o -path /var/lib/PackageKit \\
      -o -path /var/lib/ubuntu-advantage \\) -prune \\
      -o -type f ! -name '*-' -printf '%p %u:%g %m\\n' \\
      -o -type l ! -name apt-listchanges.timer -printf '%p -> %l\\n' \\
      -o -type d -printf '%p/ %u:%g %m\\n' | sort`,
  );

/** What is in the files where a machine keeps its settings, as checksums. */
export const listContents = (machine: Machine) =>
  machine.root(
    "find /etc /usr/local -xdev -type f ! -name '*-' -exec sha256sum {} + | sort -k 2",
  );

/** The lines that only one of two lists has. */
export function difference(before: string, after: string): string {
  const [old, now] = [before, after].map((text) => new Set(text.split("\n")));
  return [
    ...[...(old ?? [])]
      .filter((line) => !now?.has(line))
      .map((line) => `- ${line}`),
    ...[...(now ?? [])]
      .filter((line) => !old?.has(line))
      .map((line) => `+ ${line}`),
  ].join("\n");
}

export interface World {
  machine: Machine;
  standIn: StandIn;
  /** Prints whether something is as it should be. */
  check(name: string, isRight: unknown, detail?: unknown): void;
  /** Runs a command as Mike, with no terminal. */
  mike(command: string): ReturnType<Machine["run"]>;
  /** Runs a command as Mike at a terminal, where he agrees and types his password if he's asked. */
  mikeAtTerminal(command: string): Promise<Seen>;
  /** The whole `install`, with the approval, and the choice on the page. */
  installAtTerminal(flags?: string): Promise<Seen>;
}

/** What a person saw at a terminal. */
type Seen = Awaited<ReturnType<ReturnType<Machine["terminal"]>["end"]>>;

/** A machine, everything it talks to, and Mike's CLI on it, signed in. */
export async function createWorld(options: {
  name: string;
  folder: string;
  prepared: string;
  arch: Arch;
  releases: Map<number, string>;
  packages: string;
  check: World["check"];
}): Promise<World & { stop(): Promise<void> }> {
  const { folder, prepared, arch, name, releases, packages, check } = options;
  const servePort = await freePort();
  const standIn = await startStandIn({ releases, packages, servePort });
  const clis = new Map(
    [...releases].map(([number, path]) => [`v${number}`, path]),
  );
  const machine = await startMachine({
    ...{ folder: join(folder, name), prepared, arch, servePort, clis },
  });
  await machine.awaitStart();
  await machine.connect(standIn);
  const first = standIn.state.newest;
  await machine.root(
    `install -D -o mike -g mike /cli/v${first} /home/mike/.local/bin/agent-tools
     chown -R mike:mike /home/mike/.local`,
  );
  const login = machine.terminal(
    "mike",
    `~/.local/bin/agent-tools login --app http://127.0.0.1:${standIn.ports.app}`,
  );
  await approve(login, standIn);
  await login.see("Signed in as home-server.");

  const agree = async (terminal: ReturnType<Machine["terminal"]>) => {
    await terminal.see("Go on? [y/N]");
    terminal.type("y\n");
    await terminal.see("password for mike");
    terminal.type(`${USER.password}\n`);
  };
  return {
    ...{ machine, standIn, check },
    mike: (command) => machine.run("mike", command),
    async mikeAtTerminal(command) {
      const terminal = machine.terminal("mike", command);
      const answers: [string, string][] = [
        ["Go on? [y/N]", "y"],
        ["password for mike", USER.password],
      ];
      const typing = answers.map(([question, answer]) =>
        terminal.see(question).then(
          () => terminal.type(`${answer}\n`),
          // It ended without asking that.
          () => {},
        ),
      );
      const end = await terminal.end();
      await Promise.all(typing);
      return end;
    },
    async installAtTerminal(flags = "") {
      const terminal = machine.terminal("mike", `${COMMAND} install ${flags}`);
      await agree(terminal);
      await approve(terminal, standIn);
      await terminal.see("Now choose an address");
      standIn.choose(SERVICE_MACHINE);
      return terminal.end();
    },
    async stop() {
      await machine.stop();
      await standIn.stop();
    },
  };
}

/** What the owner does with the link: compares the code, and says yes. */
export async function approve(
  terminal: ReturnType<Machine["terminal"]>,
  standIn: StandIn,
) {
  const [, code = ""] = await terminal.see(/shows this code: (\S+)/);
  standIn.connect(code);
}
