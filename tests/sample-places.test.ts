import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Subprocess } from "bun";

const script = `
  import { takePlace } from "./scripts/pull-request/sample/places";
  const [cache, name, places, address] = process.argv.slice(1);
  await Bun.stdin.text();
  try {
    const place = takePlace(cache, {
      folder: "/work/" + name,
      branch: "branch-" + name,
      state: "in use",
    }, Number(places));
    if (address) place.ready(address);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  console.log("Holding");
  await Bun.sleep(60_000);
`;

let cache: string;
let children: Subprocess[];

function preview(name: string, places: number, address = "") {
  const child = Bun.spawn(
    ["bun", "-e", script, cache, name, String(places), address],
    {
      cwd: join(import.meta.dir, ".."),
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
  children.push(child);
  return child;
}

async function firstOutput(child: ReturnType<typeof preview>) {
  const reader = child.stdout.getReader();
  const { value } = await reader.read();
  reader.releaseLock();
  return value ? Buffer.from(value).toString().trim() : "";
}

beforeEach(async () => {
  cache = await mkdtemp(join(tmpdir(), "sample-places-"));
  children = [];
});

afterEach(async () => {
  for (const child of children) {
    if (child.exitCode === null) child.kill("SIGKILL");
  }
  await Promise.all(children.map((child) => child.exited));
  await rm(cache, { recursive: true, force: true });
});

test("a third live preview is refused and can see who has both places", async () => {
  const url = "http://localhost:4310/sample/sign-in";
  const first = preview("first", 2, url);
  first.stdin.end();
  expect(await firstOutput(first)).toBe("Holding");
  const second = preview("second", 2);
  second.stdin.end();
  expect(await firstOutput(second)).toBe("Holding");

  const third = preview("third", 2);
  third.stdin.end();
  expect(await third.exited).toBe(1);
  const refusal = await new Response(third.stderr).text();
  for (const name of ["first", "second"]) {
    expect(refusal).toContain(
      `/work/${name} (branch-${name}), showing "in use" since `,
    );
  }
  expect(refusal.match(/\d{4}-\d\d-\d\dT[^\s]+Z/g)).toHaveLength(2);
  expect(refusal).toContain(url);
  expect(refusal).toContain("Starting. Its address isn't ready yet.");
  expect(refusal).toContain(
    "You can open one of these previews or stop one with Ctrl+C where it's running.",
  );
});

test("SIGKILL frees the holder's place", async () => {
  const first = preview("first", 1);
  first.stdin.end();
  expect(await firstOutput(first)).toBe("Holding");
  first.kill("SIGKILL");
  await first.exited;

  const second = preview("second", 1);
  second.stdin.end();
  expect(await firstOutput(second)).toBe("Holding");
});

test("two simultaneous starters can't both take the last place", async () => {
  const first = preview("first", 1);
  const second = preview("second", 1);
  first.stdin.end();
  second.stdin.end();
  const [one, two] = await Promise.all([
    firstOutput(first),
    firstOutput(second),
  ]);
  expect([one, two].sort()).toEqual(["", "Holding"]);
  expect(await (one ? second : first).exited).toBe(1);
});
