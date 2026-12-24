import { COMMAND, listFiles, SERVICE_MACHINE, type World } from "../world";

/** Programs that run it without a terminal, and people who can't. */
export async function agent(world: World) {
  const { machine, standIn, check, mike } = world;
  const before = await listFiles(machine);
  const refuses = async (
    name: string,
    command: string,
    text: string,
    user = "mike",
  ) => {
    const { exitCode, stdout, stderr } = await machine.run(user, command);
    check(
      name,
      exitCode === 1 && (stdout + stderr).includes(text),
      stdout + stderr,
    );
    check(`${name}: nothing changed`, (await listFiles(machine)) === before);
  };
  await refuses(
    "without a terminal and --yes",
    `${COMMAND} install`,
    "run it again with --yes",
  );
  await refuses(
    "when sudo needs a password that nobody can type",
    `${COMMAND} install --yes`,
    "sudo didn't allow it, so nothing was changed.",
  );
  await refuses(
    "as root",
    "/cli/v28 home-connection install --yes",
    "Run this as your own user",
    "root",
  );
  await refuses(
    "the hidden command, as somebody else",
    "/cli/v28 home-connection as-root",
    "",
    "eve",
  );
  await machine.root(
    "chmod 000 /usr/bin/sudo; mv /usr/bin/sudo /usr/bin/sudo.away",
  );
  const noSudo = await mike(`${COMMAND} install --yes`);
  check(
    "without sudo on the machine",
    noSudo.exitCode === 1 &&
      noSudo.stderr.includes("sudo, which isn't on this machine"),
    noSudo.stderr,
  );
  await machine.root(
    "mv /usr/bin/sudo.away /usr/bin/sudo; chmod 4755 /usr/bin/sudo",
  );
  const noSystemd = await machine.run(
    "root",
    `unshare --mount sh -c "mount -t tmpfs none /run/systemd && setpriv --reuid mike --regid mike --init-groups env HOME=/home/mike /home/mike/.local/bin/agent-tools home-connection install --yes"`,
  );
  check(
    "without systemd, in one sentence",
    noSystemd.exitCode === 1 &&
      noSystemd.stderr.includes("needs Linux with systemd"),
    noSystemd.stderr,
  );

  // Eve's program is on the port.
  const listener = machine.run(
    "eve",
    `timeout 20 python3 -c "import socket,time; s=socket.create_server(('127.0.0.1',8765)); time.sleep(20)"`,
  );
  await Bun.sleep(1_500);
  await refuses(
    "when another program has the port",
    `${COMMAND} install --yes`,
    "Another program uses port 8765",
  );
  await listener;

  await machine.root(
    "echo 'mike ALL=(ALL) NOPASSWD: ALL' > /etc/sudoers.d/mike",
  );
  const approving = (async () => {
    const pending = /"code":"([^"]+)"/;
    for (;;) {
      const [, code] =
        (await machine.root("cat /home/mike/out 2>/dev/null || true")).match(
          pending,
        ) ?? [];
      if (code) return standIn.connect(code);
      await Bun.sleep(300);
    }
  })();
  const done = await mike(
    `${COMMAND} install --yes --json > ~/out; echo "exit $?"; cat ~/out`,
  );
  await approving;
  const [exit, ...lines] = done.stdout.trim().split("\n");
  const events = lines.map((line) => JSON.parse(line));
  check(
    "with --yes and --json, each line is JSON, and it doesn't wait for the page",
    exit === "exit 2" &&
      events.at(-1).result === "waiting" &&
      events.some(({ event }) => event === "choose"),
    done.stdout + done.stderr,
  );
  const waiting = await mike(`${COMMAND} status --json`);
  check(
    "status then says that it's the owner's turn",
    waiting.exitCode === 2,
    waiting.stdout,
  );
  standIn.choose(SERVICE_MACHINE);
  // `serve` fetches its token when the first request comes.
  await mike(`${COMMAND} status`);
  const online = await mike(`${COMMAND} status --json`);
  check("and then that it's online", online.exitCode === 0, online.stdout);
  const gone = await mike(`${COMMAND} uninstall --json`);
  check(
    "uninstall needs --yes too",
    gone.exitCode === 1 && gone.stdout.includes("confirmation_required"),
    gone.stdout,
  );
  console.log(done.stdout, waiting.stdout);
}
