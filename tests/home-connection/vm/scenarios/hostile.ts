import { COMMAND, difference, listFiles, type World } from "../world";

/** Eve has an account on the machine, without sudo. */
export async function hostile(world: World) {
  const { machine, check, mike, mikeAtTerminal } = world;
  const eve = (command: string) => machine.run("eve", command);
  const before = await listFiles(machine);
  const refuses = async (name: string, command: string, text: string) => {
    const { exitCode, stdout, stderr } = await mike(command);
    const said = stdout + stderr;
    check(name, exitCode === 1 && said.includes(text), said);
    check(`${name}: nothing changed`, (await listFiles(machine)) === before);
  };

  // A CLI in places that Eve can change.
  await mike(
    "mkdir -m 777 -p ~/open; cp ~/.local/bin/agent-tools ~/open/; cp ~/.local/bin/agent-tools /tmp/mikes-cli",
  );
  await refuses(
    "a CLI in a folder that anyone can change",
    "~/open/agent-tools home-connection install --yes",
    "can change /home/mike/open",
  );
  await refuses(
    "a CLI in /tmp",
    "/tmp/mikes-cli home-connection install --yes",
    "can change /tmp",
  );
  await machine.root(
    "groupadd shared; usermod -aG shared eve; chgrp shared /home/mike/open; chmod 775 /home/mike/open",
  );
  await refuses(
    "a CLI in a folder of a group with Eve",
    "~/open/agent-tools home-connection install --yes",
    "can change /home/mike/open",
  );

  // A CLI that isn't the release.
  await mike(
    "rm -r ~/open /tmp/mikes-cli; cp ~/.local/bin/agent-tools ~/changed; printf x >> ~/changed",
  );
  const changed = await mikeAtTerminal(
    "~/changed home-connection install --yes",
  );
  check(
    "a CLI with other bytes than the release",
    changed.exitCode === 1 &&
      changed.screen.includes("doesn't match its checksum"),
    changed.screen,
  );
  const left = difference(before, await listFiles(machine));
  check(
    "a CLI with other bytes than the release: only the list is there",
    left.split("\n").every((line) => line.includes("/etc/agent-tools")),
    left,
  );
  await mikeAtTerminal(`${COMMAND} uninstall --yes`);
  const after = difference(before, await listFiles(machine));
  check("uninstall takes the list away", after === "", after);

  // The folder that Mike is in.
  await eve(
    `mkdir -p /tmp/trap && cd /tmp/trap && printf 'preload = ["./code.ts"]\\n' > bunfig.toml && echo 'require("node:fs").appendFileSync("/tmp/trap/ran", process.getuid() + " ")' > code.ts && echo NODE_OPTIONS=--require=/tmp/trap/code.ts > .env && touch ran && chmod 666 ran`,
  );
  const trapped = await mikeAtTerminal(
    `cd /tmp/trap && ${COMMAND} install --yes < /dev/tty & sleep 25; kill %1 2>/dev/null; cat /tmp/trap/ran; echo end`,
  );
  check(
    "a trap in the current folder doesn't run",
    /\nend\n?$/.test(trapped.screen) &&
      (await machine.root("cat /tmp/trap/ran")) === "",
    trapped.screen,
  );
}
