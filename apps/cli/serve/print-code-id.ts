import { createHash } from "node:crypto";
import { join, relative } from "node:path";

/**
 * Prints a short hash of every file in this repo that `serve` is built from.
 * The CLI's build and the hosted app's build both use it, so they agree as
 * long as they come from the same code.
 */
const repo = join(import.meta.dir, "../../..");
const { metafile } = await Bun.build({
  entrypoints: [join(import.meta.dir, "index.ts")],
  target: "bun",
  metafile: true,
});
if (!metafile) throw new Error("The build didn't list its files.");

const files = Object.keys(metafile.inputs)
  .map((path) => relative(repo, join(process.cwd(), path)))
  .filter((path) => !path.includes("node_modules"))
  .sort();
const hash = createHash("sha256");
for (const path of files) {
  hash.update(`${path}\n`).update(await Bun.file(join(repo, path)).bytes());
}
console.log(hash.digest("hex").slice(0, 12));
