import { basename, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { type Arch, prepareMachine } from "./machine";
import { mirrorCloudflare } from "./packages";
import { SCENARIOS } from "./scenarios";
import { createWorld } from "./world";

/**
 * Runs `home-connection` for real, in virtual machines with systemd. README.md
 * says how. Not a part of `bun run check`: it needs QEMU, and minutes.
 */
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    image: { type: "string" },
    arch: { type: "string", default: "amd64" },
    release: { type: "string", multiple: true },
    folder: { type: "string" },
  },
});
const { image, arch, folder, release: releases = [] } = values;
if (!image || !folder || releases.length === 0) {
  throw new Error("See README.md: --image, --folder and --release are needed.");
}

const system = basename(image).replace(/\.[^.]+$/, "");
const prepared = await prepareMachine(
  resolve(folder, `prepared-${system}`),
  resolve(image),
  arch as Arch,
);

let failures = 0;
const names = positionals.length > 0 ? positionals : Object.keys(SCENARIOS);
for (const name of names) {
  const scenario = SCENARIOS[name];
  if (!scenario)
    throw new Error(`No ${name}: ${Object.keys(SCENARIOS).join(", ")}`);
  const startedAt = Date.now();
  const world = await createWorld({
    name: `${name}-${process.pid}`,
    folder: resolve(folder),
    prepared,
    arch: arch as Arch,
    releases: new Map(
      releases.map((path, index) => [28 + index, resolve(path)]),
    ),
    packages: await mirrorCloudflare(join(folder, "packages"), arch),
    check(what, isRight, detail) {
      if (!isRight) failures += 1;
      console.log(`${isRight ? "  right" : "  WRONG"}  ${name}: ${what}`);
      if (!isRight && detail !== undefined) console.log(String(detail));
    },
  });
  try {
    await scenario(world);
  } catch (error) {
    failures += 1;
    console.log(
      `  WRONG  ${name}: ${error instanceof Error ? error.message : error}`,
    );
  } finally {
    await world.stop();
  }
  console.log(`${name}: ${Math.round((Date.now() - startedAt) / 1_000)} s`);
}
process.exit(failures === 0 ? 0 : 1);
