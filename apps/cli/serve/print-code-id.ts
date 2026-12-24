import { createHash } from "node:crypto";
import { join } from "node:path";

/**
 * A short hash of the code that a file is built into, dependencies included.
 * Comments, types and what is never called aren't in it, because they change
 * nothing about what runs.
 */
export async function codeIdOf(entrypoint: string): Promise<string> {
  const { outputs } = await Bun.build({
    entrypoints: [entrypoint],
    target: "bun",
    minify: { whitespace: true, syntax: true },
  });
  const hash = createHash("sha256");
  for (const output of outputs) hash.update(await output.text());
  return hash.digest("hex").slice(0, 12);
}

/**
 * Prints the one of `serve`. The CLI's build and the hosted app's build both
 * use it, so they agree as long as they come from the same code. It's built
 * into the CLI, so another one also means a new release.
 */
if (import.meta.main) {
  console.log(await codeIdOf(join(import.meta.dir, "index.ts")));
}
