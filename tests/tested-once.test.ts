import { expect, test } from "bun:test";
import { chmod, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { jobs } = Bun.YAML.parse(
  await readFile(join(import.meta.dir, "../.github/workflows/ci.yml"), "utf8"),
) as {
  jobs: Record<string, { if: string; steps: { id?: string; run: string }[] }>;
};
const script = jobs.tested?.steps.find(({ id }) => id === "look")?.run ?? "";

/** What GitHub says, after `--jq`. Left out: it can't be asked. */
interface Answers {
  readonly head?: string;
  readonly here?: string;
  readonly there?: string;
  readonly ended?: string;
}

async function look({ head, here, there, ended }: Answers) {
  const folder = await mkdtemp(join(tmpdir(), "tested-once-"));
  const say = (text?: string) =>
    text === undefined ? "exit 1" : `echo '${text}'`;
  await writeFile(
    join(folder, "gh"),
    `#!/bin/bash
case "$2" in
  repos/o/r/commits/merged/pulls) ${say(head)} ;;
  repos/o/r/git/commits/merged) ${say(here)} ;;
  repos/o/r/git/commits/head) ${say(there)} ;;
  *ci.yml/runs?event=pull_request*head_sha=head) ${say(ended)} ;;
  *) exit 1 ;;
esac
`,
  );
  await chmod(join(folder, "gh"), 0o755);
  const output = join(folder, "output");
  await writeFile(output, "");
  // As GitHub starts it.
  await Bun.spawn(["bash", "-e", "-c", script], {
    env: {
      PATH: `${folder}:${process.env.PATH}`,
      GITHUB_REPOSITORY: "o/r",
      GITHUB_SHA: "merged",
      GITHUB_OUTPUT: output,
    },
    stdout: "ignore",
    stderr: "ignore",
  }).exited;
  return await readFile(output, "utf8");
}

const PASSED = { head: "head", here: "a1", there: "a1", ended: "success" };

test("main leaves the tests out only for files that passed them", async () => {
  expect(await look(PASSED)).toBe("already=true\n");
  const others: Answers[] = [
    { ...PASSED, head: "" },
    { ...PASSED, here: "b2" },
    { ...PASSED, here: "", there: "" },
    { ...PASSED, ended: "failure" },
    { ...PASSED, ended: "cancelled" },
    { ...PASSED, ended: "" },
    { ...PASSED, head: undefined },
    { ...PASSED, here: undefined, there: undefined },
    { ...PASSED, ended: undefined },
  ];
  for (const answers of others) expect(await look(answers)).toBe("");
});

test("nothing goes live when the tests failed or were left out for another reason, or when the CLI can't be built", () => {
  const goesLive = (
    result: string,
    already: string,
    event = "push",
    cli = "success",
  ) =>
    new Function(
      ...["github", "needs", "cancelled"],
      `return ${jobs.deploy?.if.replace(/^\$\{\{|\}\}$/g, "")}`,
    )(
      { event_name: event },
      {
        check: { result },
        tested: { outputs: { already } },
        "build-cli": { result: cli },
      },
      () => false,
    );
  expect(goesLive("success", "")).toBe(true);
  expect(goesLive("skipped", "true")).toBe(true);
  expect(goesLive("skipped", "")).toBe(false);
  expect(goesLive("failure", "")).toBe(false);
  expect(goesLive("failure", "true")).toBe(false);
  expect(goesLive("cancelled", "")).toBe(false);
  expect(goesLive("success", "", "pull_request")).toBe(false);
  expect(goesLive("success", "", "push", "failure")).toBe(false);
  expect(goesLive("skipped", "true", "push", "failure")).toBe(false);
  expect(goesLive("success", "", "push", "skipped")).toBe(false);
});
