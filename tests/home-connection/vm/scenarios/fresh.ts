import {
  COMMAND,
  difference,
  listContents,
  listFiles,
  type World,
} from "../world";

/** What may be there afterwards, and who can change it. */
const MADE = `+ /etc/agent-tools/ root:root 755
+ /etc/agent-tools/home-connection.json root:root 644
+ /etc/apt/sources.list.d/cloudflared.list root:root 644
+ /etc/systemd/system/agent-tools-serve.service root:root 644
+ /etc/systemd/system/multi-user.target.wants/agent-tools-serve.service -> /etc/systemd/system/agent-tools-serve.service
+ /usr/bin/cloudflared root:root 755
+ /usr/local/bin/agent-tools root:root 755
+ /usr/local/bin/cloudflared -> /usr/bin/cloudflared
+ /usr/local/etc/cloudflared/ root:root 755
+ /usr/local/etc/cloudflared/.installedFromPackageManager root:root 644
+ /usr/share/keyrings/cloudflare-main.gpg root:root 644
+ /var/lib/agent-tools/ agent-tools:agent-tools 700`;

/** A new machine: the plan, a good run, what it left, a second run, and `uninstall`. */
export async function fresh(world: World) {
  const { machine, standIn, check, mike, mikeAtTerminal, installAtTerminal } =
    world;
  // What apt knows of the machine's other sources.
  const other = "/var/lib/apt/lists/other.example_dists_any_InRelease";
  await machine.root(`touch ${other}`);
  const before = await listFiles(machine);
  const contents = await listContents(machine);
  const plan = await mike(`${COMMAND} install --dry-run`);
  check(
    "the plan is all it does with --dry-run",
    plan.exitCode === 0,
    plan.stderr,
  );
  check("and changes nothing", (await listFiles(machine)) === before);

  const { exitCode, screen, isStraight } = await installAtTerminal();
  check(
    "a good run ends online",
    exitCode === 0 && screen.includes("is online"),
    screen,
  );
  check("apt keeps its other lists", await machine.root(`ls ${other}`));
  check("and each line starts at the left", isStraight, screen);
  check(
    "the first link leads on to the second, which names the machine",
    /device\?\S*for=home-connection/.test(screen) &&
      /Go on to Home Connection[^\n]*\n {2}\S+\/home-connection\?machine=\S+/.test(
        screen,
      ),
    screen,
  );
  const made = difference(before, await listFiles(machine))
    .split("\n")
    // What useradd copies from /etc/skel, and the service's own.
    .filter((line) => !line.includes("/var/lib/agent-tools/."))
    .join("\n");
  check(
    "it leaves these files, which only root can change",
    made === MADE,
    made,
  );
  const login = await machine.root(
    "stat -c '%U %a' /var/lib/agent-tools/.config/agent-tools/login.json",
  );
  check(
    "only the service's user can read the sign-in",
    login === "agent-tools 600\n",
    login,
  );

  const service = await machine.root(
    `pid=$(systemctl show -p MainPID --value agent-tools-serve)
     grep -E '^(Uid|Gid|NoNewPrivs)' /proc/$pid/status | tr -s '\\t' ' '
     for path in /var/lib/agent-tools/x /usr/local/bin/x /etc/x; do
       nsenter --target $pid --mount setpriv --reuid agent-tools --regid agent-tools --clear-groups touch $path 2>&1
     done; true`,
  );
  check(
    "the service isn't root, can't become it, and can write nowhere that matters",
    /^Uid: (\d+) \1 \1 \1$/m.test(service) &&
      !/^Uid: 0/m.test(service) &&
      service.includes("NoNewPrivs: 1") &&
      service.match(/Read-only file system|Permission denied/g)?.length === 3,
    service,
  );

  const everything = await machine.root(
    `journalctl --no-pager -o cat; ps axwwe; cat /etc/agent-tools/* /etc/systemd/system/agent-tools-serve.service /var/log/*.log 2>/dev/null; true`,
  );
  const leaked = standIn
    .secrets()
    .filter((secret) => (everything + screen).includes(secret));
  check(
    "no secret is in the logs, the processes, the unit or on the screen",
    leaked.length === 0,
  );

  const again = await mike(`${COMMAND} install --yes`);
  check(
    "a second run has nothing to do, and doesn't need sudo",
    again.exitCode === 0 && again.stdout.includes("There's nothing to do."),
    again.stdout + again.stderr,
  );
  const status = await mike(`${COMMAND} status`);
  check("status says that it works", status.exitCode === 0, status.stdout);

  const logs = await mikeAtTerminal(`${COMMAND} logs`);
  check(
    "logs shows what the service said",
    logs.screen.includes("Listening on http"),
    logs.screen,
  );

  const gone = await mikeAtTerminal(`${COMMAND} uninstall`);
  check("uninstall works", gone.exitCode === 0, gone.screen);
  check(
    "and says what stays at Cloudflare, under the old name or the new one",
    gone.screen.includes("Their names start with agent-tools-home-."),
    gone.screen,
  );
  // Cloudflare's own package leaves an empty folder.
  const left = difference(before, await listFiles(machine));
  check(
    "and leaves nothing",
    left === "+ /usr/local/etc/cloudflared/ root:root 755",
    left,
  );
  const changed = difference(contents, await listContents(machine));
  check("and every other file has in it what it had", changed === "", changed);
  const rest = await machine.root(
    "id agent-tools 2>&1; systemctl status agent-tools-serve 2>&1; dpkg -l cloudflared 2>&1 | tail -1; ls -A /usr/local/etc/cloudflared; true",
  );
  check(
    "no user, service or package is left",
    /no such user[\s\S]*could not be found/.test(rest) && !/^ii/m.test(rest),
    rest,
  );
  const nothing = await mike(`${COMMAND} status`);
  check(
    "status then says that it isn't here",
    nothing.exitCode === 1 && nothing.stdout.includes("isn't on this machine"),
    nothing.stdout,
  );
  console.log(
    plan.stdout,
    screen,
    status.stdout,
    logs.screen,
    gone.screen,
    nothing.stdout,
  );
}
