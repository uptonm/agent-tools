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

function conditionOf(name: string) {
  const expression = jobs[name]?.if
    ?.replace(/^\$\{\{\s*|\s*\}\}$/g, "")
    .replace(/\bneeds\.([\w-]+)/g, 'needs["$1"]');
  return new Function("github", "needs", "cancelled", `return ${expression}`);
}

const mainPush = { event_name: "push", ref: "refs/heads/main" };
const passed = {
  check: { result: "success" },
  "build-cli": { result: "success", outputs: { changed: "false" } },
  "plan-deploy": { result: "success", outputs: {} },
};

test("nothing goes live unless all tests passed on main itself, and the CLI could be built", () => {
  // The tests and the CLI's build run on every push, whatever ran before it.
  for (const name of ["check", "build-cli"]) {
    expect(jobs[name]).toBeDefined();
    expect(jobs[name]?.if).toBeUndefined();
    expect(needsOf(name)).toEqual([]);
  }
  expect(needsOf("plan-deploy").sort()).toEqual(["build-cli", "check"]);
  expect(needsOf("deploy").sort()).toEqual([
    "build-cli",
    "check",
    "plan-deploy",
  ]);
  expect(needsOf("release")).toContain("deploy");
  for (const [name, job] of Object.entries(jobs)) {
    // Deploy explicitly checks both required results because planning is optional.
    if (name !== "deploy") expect(job.if ?? "").not.toMatch(STATUS);
  }
  const deploy = conditionOf("deploy");
  for (const name of ["check", "build-cli"]) {
    for (const result of ["failure", "cancelled", "skipped"]) {
      expect(
        deploy(mainPush, { ...passed, [name]: { result } }, () => false),
      ).toBe(false);
    }
  }
});

test("only a push to main goes live", () => {
  const deploy = conditionOf("deploy");
  const goesLive = (event: string, ref: string) =>
    deploy({ event_name: event, ref }, passed, () => false);
  expect(goesLive("push", "refs/heads/main")).toBe(true);
  expect(goesLive("push", "refs/heads/other")).toBe(false);
  expect(goesLive("pull_request", "refs/heads/main")).toBe(false);
  expect(goesLive("pull_request", "refs/pull/1/merge")).toBe(false);
  expect(deploy(mainPush, passed, () => true)).toBe(false);
});

test("deploys unless planning positively confirmed a skip", () => {
  const deploy = conditionOf("deploy");
  for (const result of ["skipped", "failure"]) {
    expect(
      deploy(
        mainPush,
        { ...passed, "plan-deploy": { result, outputs: {} } },
        () => false,
      ),
    ).toBe(true);
  }
  expect(
    deploy(
      mainPush,
      {
        ...passed,
        "plan-deploy": { result: "success", outputs: { skip: "true" } },
      },
      () => false,
    ),
  ).toBe(false);
});

test("a changed CLI bypasses planning and can publish after a successful deploy", () => {
  const cliChanged = { result: "success", outputs: { changed: "true" } };
  const plan = conditionOf("plan-deploy");
  const release = conditionOf("release");
  expect(plan(mainPush, passed)).toBe(true);
  expect(plan(mainPush, { ...passed, "build-cli": cliChanged })).toBe(false);
  expect(release(mainPush, { ...passed, deploy: { result: "success" } })).toBe(
    false,
  );
  for (const result of ["success", "failure", "skipped"]) {
    expect(
      release(mainPush, { "build-cli": cliChanged, deploy: { result } }),
    ).toBe(result === "success");
  }
});
