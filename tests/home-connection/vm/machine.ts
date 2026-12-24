import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { freePort } from "../../postgres";
import type { StandIn } from "./stand-in";

/** What QEMU needs to be a machine of each kind. */
const KINDS = {
  amd64: {
    program: "qemu-system-x86_64",
    machine: ["-machine", "q35", "-cpu", "max"],
  },
  arm64: {
    program: "qemu-system-aarch64",
    machine: [
      ...["-machine", "virt", "-cpu", "cortex-a76"],
      // Where Debian and Ubuntu have the firmware for it.
      ...["-L", "/usr/share/qemu-efi-aarch64", "-bios", "QEMU_EFI.fd"],
    ],
  },
};
export type Arch = keyof typeof KINDS;

const PASSWORD = "only-for-this-test";
export const USER = { name: "mike", password: PASSWORD };

/** The first start: two people with sudo or without, and nothing else. */
const userData = (publicKey: string) => `#cloud-config
hostname: home-server
disable_root: false
package_update: false
users:
${[
  ["mike", "ALL=(ALL) ALL"],
  ["eve", ""],
  ["root", ""],
]
  .map(([name, sudo]) =>
    [
      `  - name: ${name}`,
      `    shell: /bin/bash`,
      `    lock_passwd: false`,
      `    plain_text_passwd: ${PASSWORD}`,
      ...(sudo ? [`    sudo: "${sudo}"`] : []),
      `    ssh_authorized_keys: ["${publicKey.trim()}"]`,
    ].join("\n"),
  )
  .join("\n")}
`;

async function sh(
  command: string[],
  options: { env?: Record<string, string> } = {},
) {
  const child = Bun.spawn(command, {
    env: { ...process.env, ...options.env },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { exitCode: await child.exited, stdout, stderr };
}

async function must(command: string[]) {
  const result = await sh(command);
  if (result.exitCode !== 0)
    throw new Error(`${command.join(" ")}: ${result.stderr}`);
  return result.stdout;
}

/** How to log in to the VM, from its folder. */
const sshTo =
  (folder: string, port: number, sockets: string) => (user: string) => [
    ...["ssh", "-q", "-i", join(folder, "key"), "-p", String(port)],
    ...["-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null"],
    ...["-o", "ConnectTimeout=20", "-o", `ControlPath=${join(sockets, user)}`],
    `${user}@127.0.0.1`,
  ];

async function startQemu(folder: string, arch: Arch, more: string[] = []) {
  const at = (name: string) => join(folder, name);
  // Short, because the path of a socket may only have 108 characters.
  const sockets = await mkdtemp("/tmp/vm-");
  const port = await freePort();
  const { program, machine } = KINDS[arch];
  const child = Bun.spawn(
    [
      program,
      ...machine,
      ...["-accel", "tcg,thread=multi,tb-size=128", "-smp", "2", "-m", "896"],
      ...["-display", "none", "-serial", `file:${at("console.log")}`],
      ...["-monitor", `unix:${join(sockets, "monitor")},server,nowait`],
      ...["-drive", `file=${at("disk.qcow2")},if=virtio,cache=unsafe`],
      ...["-drive", `file=${at("seed.iso")},if=virtio,format=raw,readonly=on`],
      ...["-drive", `file=${at("cli.iso")},if=virtio,format=raw,readonly=on`],
      // It reaches no network at all. Only its SSH port is open, on this machine.
      ...[
        "-netdev",
        `user,id=net,restrict=on,hostfwd=tcp:127.0.0.1:${port}-:22`,
      ],
      ...["-device", "virtio-net-pci,netdev=net,romfile="],
      ...more,
    ],
    { stdout: Bun.file(at("qemu.log")), stderr: Bun.file(at("qemu.log")) },
  );
  const kill = () => child.kill("SIGKILL");
  process.once("exit", kill);
  return {
    sockets,
    ssh: sshTo(folder, port, sockets),
    async awaitLogin(command: string) {
      const deadline = Date.now() + 300_000;
      const login = [...sshTo(folder, port, sockets)("root"), command];
      while ((await sh(login)).exitCode !== 0) {
        if (Date.now() > deadline || child.exitCode !== null) {
          throw new Error(await Bun.file(at("console.log")).text());
        }
        await Bun.sleep(500);
      }
    },
    /** Says something to QEMU itself, and waits until it's done. */
    async tell(command: string) {
      let said = "";
      const socket = await Bun.connect({
        unix: join(sockets, "monitor"),
        socket: {
          data(_, data) {
            said += data.toString();
          },
        },
      });
      socket.write(`${command}\n`);
      while (said.split("(qemu)").length < 3) await Bun.sleep(50);
      socket.end();
    },
    async stop() {
      kill();
      await child.exited;
      process.off("exit", kill);
      await rm(sockets, { recursive: true });
    },
  };
}

/**
 * A folder with a machine that has started once, saved while it runs. Each test
 * goes on from there, which takes seconds instead of a minute.
 */
export async function prepareMachine(
  folder: string,
  image: string,
  arch: Arch,
) {
  const at = (name: string) => join(folder, name);
  if (await Bun.file(at("ready")).exists()) return folder;
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  await must(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", at("key")]);
  await must([
    ...["qemu-img", "create", "-q", "-f", "qcow2", "-F", "qcow2", "-b", image],
    ...[at("disk.qcow2"), "8G"],
  ]);
  await Bun.write(
    at("user-data"),
    userData(await Bun.file(at("key.pub")).text()),
  );
  await Bun.write(at("meta-data"), "instance-id: home-server\n");
  await must([
    ...["genisoimage", "-quiet", "-output", at("seed.iso"), "-volid", "cidata"],
    ...["-rock", at("user-data"), at("meta-data")],
  ]);
  await Bun.write(at("cli.iso"), "");
  await must(["truncate", "-s", "1G", at("cli.iso")]);
  const qemu = await startQemu(folder, arch);
  await qemu.awaitLogin("cloud-init status --wait >/dev/null; id mike && sync");
  await qemu.tell("savevm ready");
  await qemu.stop();
  await Bun.write(at("ready"), "");
  return folder;
}

/** A machine for one test, as it was saved. */
export async function startMachine(options: {
  folder: string;
  prepared: string;
  arch: Arch;
  servePort: number;
  /** CLIs for the VM, by name. It finds them in /cli. */
  clis: Map<string, string>;
}) {
  const { folder, prepared, arch, servePort, clis } = options;
  const at = (name: string) => join(folder, name);
  await mkdir(folder, { recursive: true });
  await must(["cp", "--reflink=auto", "-r", `${prepared}/.`, folder]);
  await must([
    ...[
      "genisoimage",
      "-quiet",
      "-output",
      at("cli.iso"),
      "-volid",
      "cli",
      "-rock",
    ],
    ...["-graft-points", ...[...clis].map(([name, path]) => `${name}=${path}`)],
  ]);
  // The size that the saved machine knows.
  await must(["truncate", "-s", "1G", at("cli.iso")]);
  const qemu = await startQemu(folder, arch, ["-loadvm", "ready"]);
  const { ssh } = qemu;

  /** One connection for each user, that the others go through: a login takes the emulated machine a second. */
  const open = async (user: string) => {
    const [program = "", ...args] = ssh(user);
    const child = Bun.spawn([program, "-M", "-N", "-f", ...args], {
      stdio: ["ignore", "ignore", "ignore"],
    });
    if ((await child.exited) !== 0)
      throw new Error(`No connection as ${user}.`);
  };
  const run = (user: string, command: string) => sh([...ssh(user), command]);

  return {
    arch,
    run,
    /** Fails when the command does. */
    async root(command: string) {
      const { exitCode, stdout, stderr } = await run("root", command);
      if (exitCode !== 0) throw new Error(`${command}\n${stdout}${stderr}`);
      return stdout;
    },
    async awaitStart() {
      await qemu.awaitLogin(
        `mkdir -p /cli && mount -o ro /dev/disk/by-label/cli /cli || mount -o ro /dev/vdc /cli`,
      );
      for (const user of ["root", "mike", "eve"]) await open(user);
      // It stopped when the machine was saved. Only now, because a login takes seconds.
      await this.root(`date -s @${Date.now() / 1_000}`);
    },
    copy: (from: string, to: string) =>
      must([
        "sh",
        "-c",
        `"$@" 'cat > ${to}' < '${from}'`,
        "sh",
        ...ssh("root"),
      ]),
    /** Lets the VM reach the stand-ins, and trust them. */
    async connect({ ports, certificate }: StandIn) {
      const forwards = [
        ...["-R", `127.0.0.1:${ports.app}:127.0.0.1:${ports.app}`],
        ...["-R", `127.0.0.1:443:127.0.0.1:${ports.cloudflare}`],
        ...["-L", `127.0.0.1:${servePort}:127.0.0.1:8765`],
      ];
      await must([
        ...ssh("root").slice(0, -1),
        ...forwards,
        "-O",
        "forward",
        "root@127.0.0.1",
      ]);
      const trusted = "/usr/local/share/ca-certificates/test.crt";
      await this.copy(certificate, trusted);
      await this.root(`
        cp ${trusted} /etc/test-ca.pem
        update-ca-certificates >/dev/null 2>&1
        grep -q pkg.cloudflare.com /etc/hosts || echo '127.0.0.1 pkg.cloudflare.com' >> /etc/hosts
        echo 'NODE_EXTRA_CA_CERTS=/etc/test-ca.pem' >> /etc/environment
        echo 'Defaults env_keep += "NODE_EXTRA_CA_CERTS"' > /etc/sudoers.d/test`);
    },
    /** Turns the whole machine off and on, and waits until it's there again. */
    async restart(standIn: StandIn) {
      const id = "cat /proc/sys/kernel/random/boot_id";
      const before = (await this.root(id)).trim();
      await run("root", "systemctl reboot");
      for (const user of ["root", "mike", "eve"]) {
        const [program = "", ...args] = ssh(user);
        await sh([program, "-O", "exit", ...args]);
      }
      await qemu.awaitLogin(`[ "$(${id})" != ${before} ]`);
      await this.awaitStart();
      await this.connect(standIn);
    },
    /** A person at a terminal: waits for what's shown, and types. */
    terminal(user: string, command: string) {
      const [program = "", ...args] = ssh(user);
      // Through a connection that's shared, ssh gives it no settings at all. Ctrl-c would only be a character.
      const usual = `stty sane; ${command}`;
      const child = Bun.spawn([program, "-tt", ...args, usual], {
        stdin: "pipe",
        stdout: "pipe",
        stderr: "ignore",
      });
      let screen = "";
      const reading = (async () => {
        for await (const chunk of child.stdout)
          screen += Buffer.from(chunk).toString();
      })();
      return {
        screen: () => screen.replaceAll("\r", ""),
        async see(text: string | RegExp, seconds = 180): Promise<string[]> {
          const deadline = Date.now() + seconds * 1_000;
          for (;;) {
            const found =
              typeof text === "string"
                ? screen.includes(text) && [text]
                : screen.match(text);
            if (found) return [...found];
            const isOver = child.exitCode !== null || Date.now() > deadline;
            if (isOver) throw new Error(`No ${text} in:\n${screen}`);
            await Bun.sleep(50);
          }
        },
        type(text: string) {
          child.stdin.write(text);
          child.stdin.flush();
        },
        async end(seconds = 180) {
          const timer = setTimeout(() => child.kill(), seconds * 1_000);
          const exitCode = await child.exited;
          clearTimeout(timer);
          await reading;
          return {
            exitCode,
            screen: screen.replaceAll("\r", ""),
            /** Every new line starts at the left. */
            isStraight: !/(^|[^\r])\n/.test(screen),
          };
        },
      };
    },
    async stop() {
      await qemu.stop();
      await rm(folder, { recursive: true });
    },
  };
}
export type Machine = Awaited<ReturnType<typeof startMachine>>;
