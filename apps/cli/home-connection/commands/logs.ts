import { SUDO } from "../look/system";
import { trySystem } from "../system-program";
import { UNIT_NAME } from "../unit";

const JOURNALCTL = "/usr/bin/journalctl";
const LINES = 50;

/** Debian and Ubuntu let these read what every service says. */
const READERS = ["adm", "systemd-journal"];

async function mayRead(): Promise<boolean> {
  const { stdout } = await trySystem("/usr/bin/id", [
    "--groups",
    "--name",
    String(process.getuid?.()),
  ]);
  const groups = stdout.split(" ");
  return (
    process.getuid?.() === 0 || READERS.some((name) => groups.includes(name))
  );
}

/** The service's last lines. `serve` never writes what a request held, or a token. */
export async function logs(flags: {
  follow?: boolean | undefined;
  json?: boolean | undefined;
}): Promise<number> {
  const sudo = [
    SUDO,
    ...(process.stdin.isTTY ? [] : ["--non-interactive"]),
    "--",
  ];
  const child = Bun.spawn(
    [
      ...((await mayRead()) ? [] : sudo),
      JOURNALCTL,
      `--unit=${UNIT_NAME}`,
      `--lines=${LINES}`,
      "--no-pager",
      ...(flags.follow ? ["--follow"] : []),
      ...(flags.json ? ["--output=json", "--output-fields=MESSAGE"] : []),
    ],
    { cwd: "/", stdin: "inherit", stdout: "inherit", stderr: "inherit" },
  );
  return child.exited;
}
