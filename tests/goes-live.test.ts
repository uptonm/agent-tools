import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

interface Job {
  readonly needs?: string | string[];
  readonly if?: string;
}

const { jobs } = Bun.YAML.parse(
  await readFile(join(import.meta.dir, "../.github/workflows/ci.yml"), "utf8"),
) as { jobs: Record<string, Job> };

const needsOf = (name: string) => [jobs[name]?.needs ?? []].flat();

/**
 * GitHub runs a job only when all that it needs passed, and what those need.
 * One of these in its condition turns that off.
 */
const STATUS = /\b(always|cancelled|failure|success)\s*\(/;

test("nothing goes live unless all tests passed on main itself, and the CLI could be built", () => {
  // The tests and the CLI's build run on every push, whatever ran before it.
  for (const name of ["check", "build-cli"]) {
    expect(jobs[name]).toBeDefined();
    expect(jobs[name]?.if).toBeUndefined();
    expect(needsOf(name)).toEqual([]);
  }
  expect(needsOf("deploy").sort()).toEqual(["build-cli", "check"]);
  expect(needsOf("release")).toContain("deploy");
  for (const { if: condition = "" } of Object.values(jobs)) {
    expect(condition).not.toMatch(STATUS);
  }
});

test("only a push to main goes live", () => {
  const goesLive = (event: string, ref: string) =>
    new Function("github", `return ${jobs.deploy?.if}`)({
      event_name: event,
      ref,
    });
  expect(goesLive("push", "refs/heads/main")).toBe(true);
  expect(goesLive("push", "refs/heads/other")).toBe(false);
  expect(goesLive("pull_request", "refs/heads/main")).toBe(false);
  expect(goesLive("pull_request", "refs/pull/1/merge")).toBe(false);
});
