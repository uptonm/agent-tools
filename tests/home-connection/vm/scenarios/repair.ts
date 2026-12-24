import { USER } from "../machine";
import { approve, COMMAND, SERVICE_MACHINE, type World } from "../world";

/** Parts that go missing later, an upgrade, and files that somebody changed. */
export async function repair(world: World) {
  const { machine, standIn, check, mike, mikeAtTerminal, installAtTerminal } =
    world;
  await installAtTerminal();
  const idOf = () =>
    machine.root(
      "id -u agent-tools; sha256sum /var/lib/agent-tools/.config/agent-tools/login.json",
    );
  const first = await idOf();

  await machine.root(
    "systemctl disable --now --quiet agent-tools-serve; rm /etc/systemd/system/agent-tools-serve.service; dpkg --remove cloudflared",
  );
  const broken = await mike(`${COMMAND} status`);
  check(
    "status names what's missing",
    broken.exitCode === 1 &&
      broken.stdout.includes("cloudflared isn't installed") &&
      broken.stdout.includes("The service isn't running"),
    broken.stdout,
  );
  const fixed = await mikeAtTerminal(`${COMMAND} install`);
  check(
    "install repairs it",
    fixed.exitCode === 0 && fixed.screen.includes("is online"),
    fixed.screen,
  );
  check(
    "and keeps the user and the sign-in",
    (await idOf()) === first && fixed.screen.includes("The sign-in works"),
    fixed.screen,
  );

  standIn.revoke(SERVICE_MACHINE);
  standIn.state.chosen = undefined;
  const terminal = machine.terminal("mike", `${COMMAND} install`);
  await terminal.see("Go on? [y/N]");
  terminal.type("y\n");
  // sudo may still remember the last password: this is a new terminal, so it asks.
  await terminal.see("password for mike");
  terminal.type(`${USER.password}\n`);
  await approve(terminal, standIn);
  await terminal.see("Now the last step");
  standIn.choose(SERVICE_MACHINE);
  const renewed = await terminal.end();
  check(
    "a revoked sign-in is made again",
    renewed.exitCode === 0,
    renewed.screen,
  );

  standIn.state.newest = 29;
  const old = await mike(`${COMMAND} status`);
  check(
    "status says that a release is out",
    old.exitCode === 0 && old.stdout.includes("v29 is out"),
    old.stdout,
  );
  const upgraded = await mikeAtTerminal(`${COMMAND} upgrade`);
  const running = await machine.root(
    "/proc/$(systemctl show -p MainPID --value agent-tools-serve)/exe version | head -1; /usr/local/bin/agent-tools version | head -1; ls -A /usr/local/bin",
  );
  check(
    "upgrade replaces it, and the service runs the new one",
    upgraded.exitCode === 0 && running.startsWith("v29\nv29\nagent-tools\n"),
    upgraded.screen + running,
  );
  const twice = await mike(`${COMMAND} upgrade`);
  check(
    "a second upgrade has nothing to do",
    twice.exitCode === 0 && twice.stdout.includes("Already up to date"),
    twice.stdout + twice.stderr,
  );

  await machine.root(`mv /usr/local/bin/agent-tools /root/kept
    printf '#!/bin/sh\\necho mine\\n' > /usr/local/bin/agent-tools; chmod 755 /usr/local/bin/agent-tools`);
  const refused = await mike(`${COMMAND} upgrade`);
  const theirs = await machine.root(
    "/usr/local/bin/agent-tools; mv /root/kept /usr/local/bin/agent-tools",
  );
  check(
    "upgrade leaves a program alone that isn't this CLI",
    refused.exitCode === 1 &&
      refused.stderr.includes("isn't the one that install made") &&
      theirs === "mine\n",
    refused.stdout + refused.stderr + theirs,
  );

  // Signed out by now.
  await machine.root("rm /home/mike/.config/agent-tools/login.json");
  await machine.root(
    "echo '# mine' >> /etc/systemd/system/agent-tools-serve.service; ln -sf /etc/hostname /etc/apt/sources.list.d/cloudflared.list",
  );
  const gone = await mikeAtTerminal(`${COMMAND} uninstall`);
  const left = await machine.root(
    "tail -1 /etc/systemd/system/agent-tools-serve.service; readlink /etc/apt/sources.list.d/cloudflared.list; cat /etc/hostname; systemctl is-active agent-tools-serve; systemctl is-enabled agent-tools-serve; ls -A /usr/local/bin; ls /usr/share/keyrings/cloudflare-main.gpg; true",
  );
  check(
    "signed out, uninstall works, leaves a changed file and a link alone, and says so",
    gone.exitCode === 0 &&
      gone.screen.includes("because somebody changed it") &&
      gone.screen.includes("The Home Connection page") &&
      left ===
        "# mine\n/etc/hostname\nhome-server\ninactive\ndisabled\n/usr/share/keyrings/cloudflare-main.gpg\n",
    gone.screen + left,
  );
  console.log(broken.stdout, fixed.screen, upgraded.screen, gone.screen);
}
