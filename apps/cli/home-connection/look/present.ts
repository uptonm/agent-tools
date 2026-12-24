import { readdir, readFile, realpath, stat } from "node:fs/promises";
import {
  CLI_FILE,
  CLOUDFLARE_HOST,
  CLOUDFLARE_KEYRING,
  CLOUDFLARE_SOURCE,
  SOURCES_FOLDER,
  UNIT_FILE,
  USER,
  USER_FOLDER,
} from "../names";
import { findOtherWriters } from "../other-writers";
import { type Owner, ownerOf, type Record, readRecord } from "../record";
import { trySystem } from "../system-program";
import { UNIT, UNIT_NAME } from "../unit";

/** Where systemd looks for the programs that a service starts. */
const SERVICE_PATH = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin";

export interface Account {
  readonly uid: number;
  readonly gid: number;
  readonly folder: string;
}

/** The user that `serve` runs as. */
export async function findAccount(): Promise<Account | undefined> {
  const { stdout } = await trySystem("/usr/bin/getent", ["passwd", USER]);
  const [, , uid, gid, , folder] = stdout.split(":");
  return uid && gid && folder
    ? { uid: Number(uid), gid: Number(gid), folder }
    : undefined;
}

function ownerOfAccount(
  account: Account | undefined,
  record: Record | undefined,
): Owner {
  if (!account) return "missing";
  if (!record?.user) return "theirs";
  // Without an ID, the first run stopped right after it made the user.
  const { uid = account.uid } = record.user;
  return uid === account.uid ? "ours" : "theirs";
}

/** Which release a CLI is. Undefined for one that was built by hand, or that doesn't start. */
export async function releaseOf(file: string): Promise<number | undefined> {
  // Without a login, it only says its name, and there's none in the HOME that this gives it.
  const { stdout } = await trySystem(file as `/${string}`, ["version"]).catch(
    () => ({ stdout: "" }),
  );
  const name = stdout.split("\n")[0]?.match(/^v(\d+)$/)?.[1];
  return name ? Number(name) : undefined;
}

export async function findService(name = UNIT_NAME) {
  const { stdout } = await trySystem("/usr/bin/systemctl", [
    "show",
    name,
    "--property=ActiveState,UnitFileState,MainPID",
  ]);
  const value = (key: string) =>
    stdout.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1];
  return {
    isActive: value("ActiveState") === "active",
    isEnabled: value("UnitFileState") === "enabled",
    pid: Number(value("MainPID") ?? 0),
  };
}

/** A file of somebody else's that tells apt about Cloudflare's packages. */
async function findOtherSource(): Promise<string | undefined> {
  const names = await readdir(SOURCES_FOLDER).catch(() => []);
  const paths = names.map((name) => `${SOURCES_FOLDER}/${name}`);
  for (const path of ["/etc/apt/sources.list", ...paths]) {
    if (path === CLOUDFLARE_SOURCE) continue;
    const text = await readFile(path, "utf8").catch(() => "");
    if (text.includes(`${CLOUDFLARE_HOST}/cloudflared`)) return path;
  }
  return undefined;
}

export type Present = Awaited<ReturnType<typeof lookAtPresent>>;

/** Everything of Home Connection that is on this machine, and who made it. Anyone may look. */
export async function lookAtPresent() {
  const record = await readRecord();
  const account = await findAccount();
  const cli = await ownerOf(CLI_FILE, record);
  const cliWriters =
    cli === "missing"
      ? undefined
      : await findOtherWriters(await realpath(CLI_FILE), 0);
  return {
    record,
    account,
    cli,
    /** A file or folder that others than root can change, so root can't start this CLI. */
    cliWriters,
    release:
      cli === "missing" || cliWriters ? undefined : await releaseOf(CLI_FILE),
    user: ownerOfAccount(account, record),
    hasFolder: await stat(USER_FOLDER).then(
      (folder) => folder.isDirectory(),
      () => false,
    ),
    unit: await ownerOf(UNIT_FILE, record),
    isUnitCurrent: (await readFile(UNIT_FILE, "utf8").catch(() => "")) === UNIT,
    service: await findService(),
    cloudflared: Bun.which("cloudflared", { PATH: SERVICE_PATH }) ?? undefined,
    keyring: await ownerOf(CLOUDFLARE_KEYRING, record),
    source: await ownerOf(CLOUDFLARE_SOURCE, record),
    otherSource: await findOtherSource(),
    /** cloudflared also runs as a service of its own, for a tunnel that was made by hand. */
    hasOwnTunnel: (await findService("cloudflared.service")).isActive,
  };
}
