import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { failures } from "../scripts/ci-failures";
import { fill, PARTS } from "../scripts/pull-request/template";

const root = join(import.meta.dir, "..");

test("only stale generated text gets one more look", () => {
  const body = PARTS.map(
    ({ title, id }) =>
      `## ${title}\n\n` +
      (id === "links"
        ? "https://github.com/uptonm/agent-tools/blob/main/CONTRIBUTING.md#test-it-without-waiting-twice https://linear.app/uptonm/issue/UPT-477"
        : fill("", "Example", "abc1234")),
  ).join("\n\n");
  function check(text: string, first: boolean) {
    return Bun.spawnSync(
      ["bun", "scripts/pull-request/check.ts", ...(first ? ["--first"] : [])],
      {
        cwd: root,
        stdin: Buffer.from(
          JSON.stringify({ body: text, head: { sha: "def5678" } }),
        ),
      },
    ).exitCode;
  }
  expect(check(body, true)).toBe(75);
  expect(check(body, false)).toBe(1);
  expect(check(body.replace("UPT-477", "missing"), true)).toBe(1);
  expect(check(body.replaceAll("abc1234", "def5678"), true)).toBe(0);
});

test("two callers of a broken fixture fail together and the command stays red", async () => {
  const dir = mkdtempSync(join(tmpdir(), "broken-"));
  try {
    const path = join(dir, "broken.test.ts");
    await Bun.write(
      path,
      `import {test} from "bun:test";
function broken(){throw new Error("missing fixture")}
test("first",broken);test("second",broken)`,
    );
    const summary = join(dir, "summary");
    const result = Bun.spawnSync(
      ["bash", "scripts/ci-check.sh", "bun", "test", path],
      { cwd: root, env: { ...process.env, GITHUB_STEP_SUMMARY: summary } },
    );
    expect(result.exitCode).toBe(1);
    expect(readFileSync(summary, "utf8")).toContain(
      "2 × error: missing fixture",
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("distinct errors stay separate", () => {
  const groups = failures(
    "a.ts(1,2): error TS123: no type\nb.ts(3,4): error TS123: no type\nc.ts(1,1): error TS234: other",
  );
  expect([...groups.values()]).toEqual([
    ["a.ts(1,2)", "b.ts(3,4)"],
    ["c.ts(1,1)"],
  ]);
});

test("a slow regression excluded from early feedback still fails the full run", async () => {
  const cwd = mkdtempSync(join(tmpdir(), "affected-"));
  function run(...cmd: string[]) {
    return Bun.spawnSync(cmd, { cwd });
  }
  try {
    await Bun.write(
      join(cwd, "tests/timings.json"),
      JSON.stringify({ files: { "tests/slow.test.ts": 50000 } }),
    );
    for (const file of ["fast", "slow"])
      await Bun.write(
        join(cwd, `tests/${file}.test.ts`),
        `import {test,expect} from "bun:test";import {value} from "../${file}";test("${file}",()=>expect(value).toBe(1))`,
      );
    for (const file of ["fast", "slow"])
      await Bun.write(join(cwd, `${file}.ts`), "export const value=1");
    expect(run("git", "init", "-q").exitCode).toBe(0);
    expect(run("git", "add", ".").exitCode).toBe(0);
    expect(
      run(
        "git",
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.com",
        "commit",
        "-qm",
        "base",
      ).exitCode,
    ).toBe(0);
    const early = () =>
      run("bun", join(root, "scripts/check-quick.ts"), "--ci", "HEAD");
    await Bun.write(join(cwd, "slow.ts"), "export const value=2");
    expect(early().exitCode).toBe(0);
    expect(run("bun", "test", "--isolate").exitCode).toBe(1);
    await Bun.write(join(cwd, "fast.ts"), "export const value=2");
    expect(early().exitCode).toBe(1);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("early feedback never filters or replaces the six full checks", () => {
  const workflow = Bun.YAML.parse(
    readFileSync(join(root, ".github/workflows/ci.yml"), "utf8"),
  ) as {
    jobs: {
      check: {
        strategy: { matrix: { part: number[] } };
        steps: { name?: string; run?: string; if?: string }[];
      };
    };
  };
  const { strategy, steps } = workflow.jobs.check;
  expect(strategy.matrix.part).toEqual([1, 2, 3, 4, 5, 6]);
  const early = steps.findIndex((step) => step.name === "Short affected tests");
  const full = steps.findIndex((step) => step.name === "Run tests");
  expect(early).toBeGreaterThan(
    steps.findIndex((step) => step.run?.includes("chmod 600")),
  );
  expect(full).toBeGreaterThan(early);
  expect(steps[full]?.if).toBeUndefined();
  expect(steps[full]?.run?.trim().split("\n").at(-1)).toBe(
    `bash scripts/ci-check.sh bun test --isolate --timeout=30000 --shard=\${{ matrix.part }}/6 --timings=tests/timings.json`,
  );
});
