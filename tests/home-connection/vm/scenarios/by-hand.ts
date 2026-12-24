import { UNIT } from "../../../../apps/cli/home-connection/unit";
import { approve, COMMAND, difference, listFiles, type World } from "../world";

/** A machine that was set up with the steps by hand, as docs/setup.md had them before. */
export async function byHand(world: World) {
  const { machine, standIn, check, mike, mikeAtTerminal } = world;
  await machine.root(`install -m 755 /cli/v28 /usr/local/bin/agent-tools
    useradd --system --create-home --home-dir /var/lib/agent-tools agent-tools`);
  const login = machine.terminal(
    "root",
    `sudo -u agent-tools -H agent-tools login --app http://127.0.0.1:${standIn.ports.app}`,
  );
  await approve(login, standIn);
  await login.end();
  await machine.root(`cat > /etc/systemd/system/agent-tools-serve.service <<'X'\n${UNIT}X
    systemctl daemon-reload && systemctl enable --quiet --now agent-tools-serve`);
  const before = await listFiles(machine);

  const stopped = await mike(`${COMMAND} install --yes`);
  check(
    "install stops at what it didn't make, and names it",
    stopped.exitCode === 1 &&
      stopped.stdout.includes("install didn't make it") &&
      stopped.stdout.includes("--use-existing"),
    stopped.stdout,
  );
  check("and changes nothing", (await listFiles(machine)) === before);

  const used = machine.terminal("mike", `${COMMAND} install --use-existing`);
  await used.see("Go on? [y/N]");
  used.type("y\n");
  await used.see("password for mike");
  used.type("only-for-this-test\n");
  await used.see("Now choose an address");
  standIn.choose("home-server");
  const { exitCode, screen } = await used.end();
  check(
    "with --use-existing it adds what's missing, and keeps the sign-in",
    exitCode === 0 &&
      screen.includes("The sign-in works") &&
      // As it was signed in by hand, without our addition.
      screen.includes("choose home-server.") &&
      !screen.includes("Go on to Home Connection") &&
      !screen.includes("press Connect"),
    screen,
  );

  const gone = await mikeAtTerminal(`${COMMAND} uninstall`);
  const left = difference(before, await listFiles(machine));
  check(
    "uninstall takes away only what install added",
    gone.exitCode === 0 &&
      !gone.screen.includes("Revoke") &&
      left === "+ /usr/local/etc/cloudflared/ root:root 755",
    gone.screen + left,
  );
  const service = await machine.root(
    "systemctl is-active agent-tools-serve; id -un agent-tools",
  );
  check(
    "and the service by hand still runs",
    service === "active\nagent-tools\n",
    service,
  );
  console.log(stopped.stdout, screen, gone.screen);
}
