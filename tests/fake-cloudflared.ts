import { chmod, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * Stands in for the `cloudflared` program on the home box. Like the real one
 * (2026.12.2), it reads the tunnel's token from the file it's told, says on
 * `/ready` whether it's connected, and never gives up: not even on a tunnel
 * that doesn't exist. It runs with an empty environment, so what it needs to
 * know is written into it.
 */
export async function installFakeCloudflared(folder: string, fakeUrl: string) {
  const path = join(folder, "fake-cloudflared");
  const program = join(path, "cloudflared");
  const seen = join(path, "seen.jsonl");
  await mkdir(path, { recursive: true });
  await Bun.write(seen, "");
  await Bun.write(
    program,
    `#!${process.execPath}
const { appendFileSync, readFileSync } = require("node:fs");
const argv = process.argv.slice(2);
appendFileSync(${JSON.stringify(seen)}, JSON.stringify({ argv, env: process.env }) + "\\n");
const after = (flag) => argv[argv.indexOf(flag) + 1];
const token = readFileSync(after("--token-file"), "utf8");
const [hostname, port] = after("--metrics").split(":");
let isConnected = false;
Bun.serve({
  hostname,
  port: Number(port),
  fetch: () => new Response("", { status: isConnected ? 200 : 503 }),
});
for (;;) {
  try {
    const response = await fetch(${JSON.stringify(`${fakeUrl}/connect`)}, { method: "POST", body: token });
    if (response.ok) {
      isConnected = true;
      console.log("fake cloudflared: connected");
      for await (const _ of response.body);
    }
  } catch {}
  isConnected = false;
  await Bun.sleep(1_000);
}
`,
  );
  await chmod(program, 0o755);
  return {
    /** A folder for PATH. */
    path,
    /** How it was started, each time. */
    seen: async (): Promise<{ argv: string[]; env: object }[]> =>
      (await readFile(seen, "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line)),
  };
}
