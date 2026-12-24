import { afterAll, beforeAll, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import {
  chmod,
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLOUDFLARE_KEY } from "../../apps/cli/home-connection/cloudflare-key";
import { judgeClock } from "../../apps/cli/home-connection/look/clock";
import { listenerIn } from "../../apps/cli/home-connection/look/port";
import { nameIn } from "../../apps/cli/home-connection/look/system";
import { findOtherWriters } from "../../apps/cli/home-connection/other-writers";
import { checksumOf, ownerOf } from "../../apps/cli/home-connection/record";
import { UNIT } from "../../apps/cli/home-connection/unit";

let folder: string;
beforeAll(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "agent-tools-look-")));
});
afterAll(() => rm(folder, { recursive: true }));

test("the way by hand in the docs has the same service", async () => {
  const docs = join(import.meta.dir, "../../docs/setup.md");
  expect(await Bun.file(docs).text()).toContain(`\`\`\`ini\n${UNIT}\`\`\``);
});

test("Cloudflare's key is the one with the fingerprint we name", () => {
  // A key's first packet: a byte, two for its length, and what the fingerprint is made of.
  const length = CLOUDFLARE_KEY.readUInt16BE(1);
  const packet = CLOUDFLARE_KEY.subarray(0, 3 + length);
  expect(createHash("sha1").update(packet).digest("hex")).toBe(
    "cc94b39c77ae7342a68b89628a682d308d4e5e73",
  );
});

test("a file is only ours as we made it, and a link never is", async () => {
  const at = (name: string) => join(folder, name);
  await writeFile(at("same"), "ours");
  await writeFile(at("edited"), "not any more");
  await writeFile(at("other"), "ours");
  await symlink(at("same"), at("link"));
  await mkdir(at("folder"));
  const checksum = [checksumOf("ours")];
  const names = ["same", "edited", "link", "folder", "gone"];
  const files = Object.fromEntries(names.map((name) => [at(name), checksum]));
  const record = { files, cloudflared: false };
  expect(await ownerOf(at("same"), record)).toBe("ours");
  expect(await ownerOf(at("edited"), record)).toBe("changed");
  expect(await ownerOf(at("link"), record)).toBe("changed");
  expect(await ownerOf(at("folder"), record)).toBe("changed");
  expect(await ownerOf(at("gone"), record)).toBe("missing");
  expect(await ownerOf(at("other"), record)).toBe("theirs");
  expect(await ownerOf(at("same"), undefined)).toBe("theirs");
});

test("a file that others can change isn't for root", async () => {
  const inner = join(folder, "inner");
  const file = join(inner, "file");
  await mkdir(inner);
  await writeFile(file, "");
  const uid = process.getuid?.() ?? 0;
  await chmod(file, 0o666);
  expect(await findOtherWriters(file, uid)).toBe(file);
  await chmod(file, 0o755);
  await chmod(inner, 0o777);
  expect(await findOtherWriters(file, uid)).toBe(inner);
  // Somebody else's.
  expect(await findOtherWriters(file, uid + 1)).toBe(file);
});

test("the clock may be as wrong as serve allows", () => {
  const stateAt = (aheadMs: number | undefined, isSynced = true) =>
    judgeClock(aheadMs, isSynced).state;
  expect(stateAt(0)).toBe("ok");
  expect(stateAt(-1_500)).toBe("ok");
  expect(stateAt(-10_000)).toBe("problem");
  expect(stateAt(25_000)).toBe("ok");
  expect(stateAt(60_000)).toBe("problem");
  expect(stateAt(0, false)).toBe("note");
  expect(stateAt(undefined)).toBe("ok");
  expect(judgeClock(-240_000, true).text).toBe(
    "The clock is 240 seconds behind",
  );
});

test("finds who listens on a port", () => {
  const table = `  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode
   0: 0100007F:223D 00000000:0000 0A 00000000:00000000 00:00000000 00000000   990        0 5561 1
   1: 0100007F:1F90 0100007F:223D 01 00000000:00000000 00:00000000 00000000  1000        0 5562 1`;
  expect(listenerIn(table, 8765)).toBe(990);
  // Connected, but not listening.
  expect(listenerIn(table, 8080)).toBeUndefined();
});

test("names the system", () => {
  const debian = 'NAME="Debian GNU/Linux"\nVERSION_ID="13"\n';
  expect(nameIn(debian)).toBe("Debian 13");
  expect(nameIn("ID=arch\nNAME=Arch\n")).toBe("Arch");
});
