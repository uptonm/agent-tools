import { USER } from "../machine";
import {
  approve,
  COMMAND,
  difference,
  listFiles,
  SERVICE_MACHINE,
  type World,
} from "../world";

/** Runs that stop halfway, in every way they can. */
export async function halfway(world: World) {
  const { machine, standIn, check, mikeAtTerminal } = world;
  const before = await listFiles(machine);
  const start = async (question = "password for mike") => {
    const terminal = machine.terminal("mike", `${COMMAND} install`);
    await terminal.see("Go on? [y/N]");
    terminal.type("y\n");
    await terminal.see(question);
    terminal.type(`${USER.password}\n`);
    return terminal;
  };
  // The brackets keep it from finding the shell that this runs in.
  const processes = () =>
    machine.root("pgrep -af '[h]ome-connection|[u]seradd|[a]pt-get' || true");

  // Killed while it copies the CLI.
  const killed = await start();
  const killCopying = () =>
    machine.root(
      "until ls /usr/local/bin/.agent-tools-* 2>/dev/null; do :; done; pkill -KILL -u root -f as-root",
    );
  await killCopying();
  const afterKill = await killed.end();
  const copies = () =>
    machine.root("ls -d /usr/local/bin/.agent-tools-* 2>/dev/null || true");
  const [firstCopy, notes] = [
    (await copies()).trim(),
    await machine.root("cat /etc/agent-tools/home-connection.json"),
  ];
  check(
    "killed: it says that it stopped",
    afterKill.exitCode === 1 &&
      afterKill.screen.includes("stopped before it was done"),
    afterKill.screen,
  );
  check(
    "and the copy that stays is on the list",
    firstCopy !== "" && notes.includes(firstCopy.split("/").at(-1) ?? "?"),
    firstCopy + notes,
  );
  const dropped = await mikeAtTerminal(`${COMMAND} uninstall`);
  const none = difference(before, await listFiles(machine));
  check(
    "uninstall right after that leaves nothing",
    dropped.exitCode === 0 && dropped.screen.includes(firstCopy) && none === "",
    dropped.screen + none,
  );
  const again = await start();
  await killCopying();
  await again.end();

  standIn.state.cloudflare = "down";
  const failed = await mikeAtTerminal(`${COMMAND} install`);
  check(
    "Cloudflare is down: it names the step, why, and how to go on",
    failed.exitCode === 1 &&
      /failed {2}cloudflared[\s\S]*503[\s\S]*To go on from here/.test(
        failed.screen,
      ),
    failed.screen,
  );
  const old = await copies();
  check("and the copy from before is gone", old === "", old);
  standIn.state.cloudflare = "works";

  // Ctrl-c, first while apt installs and then while it waits for the approval.
  const pressCtrlC = async (
    name: string,
    until: (terminal: Awaited<ReturnType<typeof start>>) => Promise<unknown>,
  ) => {
    const terminal = await start();
    await until(terminal);
    terminal.type("\x03");
    const end = await terminal.end(60);
    const rest = `${await processes()}${await machine.root("dpkg --audit")}`;
    check(
      `ctrl-c ${name}: it says so, ends, and leaves nothing running or half done`,
      end.exitCode === 1 &&
        end.isStraight &&
        /Stopping[\s\S]*To go on from here/.test(end.screen) &&
        rest === "",
      end.screen + rest,
    );
    return end;
  };
  await pressCtrlC("while apt installs", () =>
    machine.root("until pgrep -f '[a]pt-get.* install' >/dev/null; do :; done"),
  );
  const stopped = await pressCtrlC("while it waits for the approval", (each) =>
    each.see(/shows this code: (\S+)/),
  );

  // Everything is made by now, except for the sign-in.
  const undone = await mikeAtTerminal(`${COMMAND} uninstall`);
  const kept = difference(before, await listFiles(machine));
  const rest = await machine.root(
    "id agent-tools 2>&1; systemctl status agent-tools-serve 2>&1; dpkg -l cloudflared 2>&1 | tail -1; true",
  );
  check(
    "uninstall in the middle leaves nothing",
    undone.exitCode === 0 &&
      kept === "+ /usr/local/etc/cloudflared/ root:root 755" &&
      /no such user[\s\S]*could not be found/.test(rest) &&
      !/^ii/m.test(rest),
    undone.screen + kept + rest,
  );

  // The connection breaks while it waits for the approval.
  const cut = await start();
  const [, code = ""] = await cut.see(/shows this code: (\S+)/);
  await machine.root(
    "pkill -KILL -u mike -f 'agent-tools home-connection install'",
  );
  await Bun.sleep(1_500);
  const orphans = await processes();
  check("the terminal is gone: root stops too", orphans === "", orphans + code);

  const last = await start();
  await approve(last, standIn);
  await last.see("Now the last step");
  standIn.choose(SERVICE_MACHINE);
  const { exitCode, screen } = await last.end();
  check(
    "the next run goes on from there",
    exitCode === 0 &&
      !screen.includes("done  agent-tools v28") &&
      !screen.includes("done  cloudflared"),
    screen,
  );

  await machine.root("systemctl disable --now --quiet agent-tools-serve");
  const gone = await mikeAtTerminal(`${COMMAND} uninstall`);
  const left = difference(before, await listFiles(machine));
  check(
    "uninstall then leaves nothing",
    gone.exitCode === 0 &&
      left === "+ /usr/local/etc/cloudflared/ root:root 755",
    gone.screen + left,
  );
  console.log(afterKill.screen, failed.screen, stopped.screen, screen);
}
