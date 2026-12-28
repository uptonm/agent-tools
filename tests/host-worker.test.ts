import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { join } from "node:path";

const folder = join(import.meta.dir, "../scripts/host-worker");
const WORKER = "claude-worker";
const HOME = `/home/${WORKER}`;

function run(command: string[], input?: string) {
  const ran = Bun.spawnSync(command, {
    stdin: input === undefined ? "ignore" : Buffer.from(input),
  });
  return {
    code: ran.exitCode,
    out: ran.stdout.toString(),
    err: ran.stderr.toString(),
  };
}

/** What has to work for the test to go on, as root. */
function asRoot(...command: string[]): string {
  const ran = run(["sudo", "-n", ...command]);
  if (ran.code !== 0) throw new Error(`${command.join(" ")}: ${ran.err}`);
  return ran.out.trim();
}

const script = (name: string, input?: string) =>
  run(["sudo", "-n", "bash", join(folder, name)], input);
const exists = (user: string) => run(["getent", "passwd", user]).code === 0;

// The scripts make and delete real users. Only GitHub's machines are thrown
// away afterwards, and they let their user become root without a password.
const isThrowaway =
  process.env.GITHUB_ACTIONS === "true" && process.platform === "linux";

test.skipIf(process.getuid?.() === 0)("does nothing without root", () => {
  for (const name of ["install.sh", "remove.sh"]) {
    const ran = run(["bash", join(folder, name)]);
    expect(ran.code).toBe(1);
    expect(ran.err).toContain("Run this with sudo");
  }
});

describe.skipIf(!isThrowaway)("a worker without sudo, for real", () => {
  const modes: [string, string][] = [];

  /**
   * GitHub's machine has open home folders, which the script rightly refuses.
   * It also has all of Rust in /etc/skel, which every new home gets a copy of:
   * that can take longer than a test may.
   */
  beforeAll(() => {
    asRoot("mv", "/etc/skel", "/etc/skel.kept");
    asRoot("mkdir", "-m", "755", "/etc/skel");
    for (const line of asRoot("getent", "passwd").split("\n")) {
      const [, , uid, , , home] = line.split(":");
      if (Number(uid) < 1000 || Number(uid) >= 65534 || !home) continue;
      if (run(["sudo", "-n", "test", "-d", home]).code !== 0) continue;
      modes.push([home, asRoot("stat", "-c", "%a", home)]);
      asRoot("chmod", "750", home);
    }
  });

  afterAll(() => {
    for (const user of [WORKER, "open-person", "closed-service"]) {
      if (exists(user)) asRoot("userdel", "--remove", "--force", user);
    }
    asRoot("rm", "-f", "/etc/agent-tools/host-worker");
    for (const [home, mode] of modes) asRoot("chmod", mode, home);
    asRoot("rm", "-rf", "/etc/skel");
    asRoot("mv", "/etc/skel.kept", "/etc/skel");
  });

  test("makes a user with no way to root, and checks it again", () => {
    const first = script("install.sh");
    expect(first.err).toBe("");
    expect(first.code).toBe(0);
    expect(asRoot("id", "-nG", WORKER)).toBe(WORKER);
    expect(asRoot("stat", "-c", "%a", HOME)).toBe("700");
    expect(
      run(["sudo", "-n", "runuser", "-u", WORKER, "--", "sudo", "-n", "true"])
        .code,
    ).not.toBe(0);
    expect(script("install.sh").code).toBe(0);
  }, 30_000);

  test("says which group or home folder lets it past, and keeps the user", () => {
    asRoot("usermod", "-aG", "docker", WORKER);
    const grouped = script("install.sh");
    expect(grouped.code).toBe(1);
    expect(grouped.err).toContain("other groups than its own");
    asRoot("gpasswd", "-d", WORKER, "docker");

    asRoot("useradd", "--create-home", "open-person");
    asRoot("chmod", "755", "/home/open-person");
    const open = script("install.sh");
    expect(open.code).toBe(1);
    expect(open.err).toContain("chmod 750 /home/open-person");
    expect(exists(WORKER)).toBe(true);
    asRoot("chmod", "750", "/home/open-person");
    expect(script("install.sh").code).toBe(0);
  }, 30_000);

  test("removes it only after its name is typed", () => {
    const refused = script("remove.sh", "yes\n");
    expect(refused.code).toBe(1);
    expect(refused.err).toContain("Nothing was removed");
    expect(script("remove.sh", "").code).toBe(1);
    expect(exists(WORKER)).toBe(true);

    const removed = script("remove.sh", `${WORKER}\n`);
    expect(removed.err).toBe("");
    expect(removed.code).toBe(0);
    expect(exists(WORKER)).toBe(false);
    expect(run(["sudo", "-n", "test", "-e", HOME]).code).not.toBe(0);
  }, 30_000);

  test("leaves no user behind when a sign-in could be read", () => {
    // A service's folder may be open, but not the sign-in in it.
    const file = "/var/lib/closed-service/.config/agent-tools/login.json";
    asRoot(
      "useradd",
      "--system",
      "--create-home",
      ...["--home-dir", "/var/lib/closed-service"],
      "closed-service",
    );
    asRoot("chmod", "755", "/var/lib/closed-service");
    asRoot("mkdir", "-p", "/var/lib/closed-service/.config/agent-tools/agents");
    asRoot("touch", file);
    asRoot("chmod", "644", file);
    const ran = script("install.sh");
    expect(ran.code).toBe(1);
    expect(ran.err).toContain(`chmod 600 ${file}`);
    expect(ran.err).toContain("Took the user claude-worker away again");
    expect(exists(WORKER)).toBe(false);
    asRoot("userdel", "--remove", "--force", "closed-service");
  }, 30_000);

  test("never takes over or deletes a user that it didn't make", () => {
    asRoot("useradd", "--create-home", WORKER);
    for (const name of ["install.sh", "remove.sh"]) {
      const ran = script(name, `${WORKER}\n`);
      expect(ran.code).toBe(1);
      expect(ran.err).toContain("Nothing was changed");
    }
    expect(exists(WORKER)).toBe(true);
  }, 30_000);
});
