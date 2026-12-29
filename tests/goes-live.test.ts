import { expect, test } from "bun:test";
import { chmod, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

interface Job {
  needs?: string | string[];
  if?: string;
  permissions: Record<string, string>;
  steps: { run?: string }[];
}

async function workflow(name: string) {
  return Bun.YAML.parse(
    await Bun.file(
      join(import.meta.dir, `../.github/workflows/${name}.yml`),
    ).text(),
  ) as {
    on: Record<string, unknown>;
    concurrency: Record<string, unknown>;
    jobs: Record<string, Job>;
  };
}
const train = await workflow("train");
const ci = await workflow("ci");

test("only fresh scheduled and manual runs on upstream main can use OIDC", () => {
  expect(Object.keys(train.on).sort()).toEqual([
    "schedule",
    "workflow_dispatch",
  ]);
  expect(train.on.schedule).toEqual(
    ["7 7,10,13,16,19,22 * * *", "37 8,11,14,17,20 * * *", "7 3 * * *"].map(
      (cron) => ({ cron, timezone: "America/New_York" }),
    ),
  );
  for (const name of ["check", "build-cli"]) {
    expect(ci.jobs[name]).toBeDefined();
    expect(ci.jobs[name]?.if).toBeUndefined();
  }
  for (const job of Object.values(ci.jobs))
    expect(job.permissions["id-token"]).toBeUndefined();
  for (const name of ["plan", "deploy"]) {
    const job = train.jobs[name];
    expect(job?.permissions["id-token"]).toBe("write");
    const allowed = new Function("github", `return ${job?.if}`);
    const github = {
      repository: "uptonm/agent-tools",
      ref: "refs/heads/main",
      run_attempt: 1,
      event_name: "schedule",
    };
    expect(allowed(github)).toBe(true);
    expect(allowed({ ...github, event_name: "workflow_dispatch" })).toBe(true);
    for (const change of [
      { event_name: "pull_request" },
      { event_name: "pull_request_target" },
      { event_name: "push" },
      { ref: "refs/heads/other" },
      { repository: "example/fork" },
      { run_attempt: 2 },
    ])
      expect(allowed({ ...github, ...change })).toBe(false);
    expect(
      job?.steps.some((step) => step.run === `bash .github/train.sh ${name}`),
    ).toBe(true);
  }
});

test("one lock covers both triggers through CLI publication, with no bypass of a failed job", () => {
  expect(train.concurrency).toEqual({
    group: "agent-tools-production",
    queue: "max",
    "cancel-in-progress": false,
  });
  expect(train.jobs["build-cli"]?.needs).toBe("plan");
  expect(train.jobs["build-cli"]?.if).toContain(
    "needs.plan.outputs.base != ''",
  );
  expect(train.jobs.deploy?.needs).toEqual(["plan", "build-cli"]);
  expect(train.jobs.release?.needs).toEqual(["build-cli", "deploy"]);
  for (const job of Object.values(train.jobs))
    expect(job.if).not.toMatch(/\b(always|cancelled|failure|success)\s*\(/);
});

async function fixture() {
  const cwd = await mkdtemp(join(tmpdir(), "train-"));
  const env = {
    PATH: `${cwd}:/usr/bin:/bin`,
    HOME: cwd,
    GITHUB_OUTPUT: join(cwd, "output"),
    GITHUB_STEP_SUMMARY: join(cwd, "summary"),
    GITHUB_ACTOR_ID: "123",
    GITHUB_RUN_ID: "456",
    GITHUB_REPOSITORY: "example/test",
    VERCEL_PROJECT_ID: "project",
    VERCEL_ORG_ID: "team",
    VERCEL_TOKEN: "fake",
  };
  const run = (cmd: string[], extra: Record<string, string> = {}) =>
    Bun.spawnSync(cmd, { cwd, env: { ...env, ...extra } });
  const git = (...args: string[]) => {
    const result = run(["git", ...args]);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    return result.stdout.toString().trim();
  };
  git("init", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.invalid");
  const commit = async (n: number, path = "app") => {
    await Bun.write(join(cwd, path), String(n));
    git("add", path);
    git("commit", "-m", `Merge pull request #${n} from example/UPT-${n}`);
    return git("rev-parse", "HEAD");
  };
  const live = Bun.file(join(cwd, "live"));
  const base = await commit(1);
  await Bun.write(live, base);
  const fake = async (path: string, body: string) => {
    await Bun.write(join(cwd, path), `#!/bin/bash\nset -eu\n${body}`);
    await chmod(join(cwd, path), 0o755);
  };
  await fake(
    "curl",
    `case "$*" in
    *projects/*) echo '{"targets":{"production":{"id":"dpl_fake","readyState":"READY"}}}' ;;
    *deployments/dpl_fake*) jq -n --arg sha "$(cat live)" '{projectId:"project",readyState:"READY",target:"production",meta:{githubCommitSha:$sha}}' ;;
    *v7/deployments*) echo '{"deployments":[]}' ;;
    *) exit 1 ;;
  esac`,
  );
  await fake(
    "gh",
    `[[ "$*" == *ci.yml/runs?event=push* ]] || exit 1
  jq -n --arg sha "\${2##*head_sha=}" --arg result "\${CI_RESULT:-success}" '{workflow_runs:[{head_sha:$sha,event:"push",head_branch:"main",conclusion:$result}]}'`,
  );
  await fake(
    ".github/vercel/node_modules/.bin/vercel",
    `echo "$*" >> builds
    test "\${FAIL:-}" != yes
    if [[ -n "\${MERGE:-}" ]]; then
      git switch -c topic
      echo 3 > app
      git commit -am "Change during deploy"
      git switch main
      git merge --no-ff topic -m "Merge pull request #3"
    fi
    if [[ -z "\${NO_PROMOTION:-}" ]]; then echo "$GITHUB_SHA" > live; fi`,
  );
  const execute = (mode: string, extra: Record<string, string> = {}) =>
    run(["bash", join(import.meta.dir, "../.github/train.sh"), mode], {
      GITHUB_SHA: git("rev-parse", "HEAD"),
      GITHUB_EVENT_NAME: "schedule",
      ...extra,
    });
  const plan = async (extra: Record<string, string> = {}) => {
    await Bun.write(env.GITHUB_OUTPUT, "");
    const result = execute("plan", extra);
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    return (await Bun.file(env.GITHUB_OUTPUT).text())
      .trim()
      .replace(/^base=/, "");
  };
  return {
    base,
    commit,
    execute,
    plan,
    live,
    summary: Bun.file(env.GITHUB_STEP_SUMMARY),
    builds: Bun.file(join(cwd, "builds")),
  };
}

test("empty trains skip, a burst deploys once and a queued escape rechecks production", async () => {
  const f = await fixture();
  expect(await f.plan()).toBe("");
  await f.commit(2);
  const target = await f.commit(3);
  expect(await f.plan()).toBe(f.base);
  expect(f.execute("deploy", { BASE: f.base }).exitCode).toBe(0);
  expect(
    await f.plan({ GITHUB_EVENT_NAME: "workflow_dispatch", REASON: "retry" }),
  ).toBe("");
  expect(f.execute("deploy", { BASE: f.base }).exitCode).not.toBe(0);
  expect((await f.builds.text()).trim().split("\n")).toEqual([
    expect.stringContaining(`trainSha=${target} --meta trainBase=${f.base}`),
  ]);
  expect(await f.summary.text()).toContain("#2");
  expect(await f.summary.text()).toContain("UPT-3");
});

test("a failed deploy retains the range, manual recovery records who, why, target and result", async () => {
  const f = await fixture();
  await f.commit(2);
  const target = await f.commit(3);
  expect(f.execute("plan", { CI_RESULT: "failure" }).exitCode).not.toBe(0);
  expect(
    f.execute("deploy", { BASE: await f.plan(), FAIL: "yes" }).exitCode,
  ).not.toBe(0);
  expect(await f.live.text()).toBe(f.base);
  const BASE = await f.plan({
    GITHUB_EVENT_NAME: "workflow_dispatch",
    REASON: "outage",
  });
  expect(BASE).toBe(f.base);
  expect(f.execute("deploy", { BASE }).exitCode).toBe(0);
  const audit = await f.summary.text();
  expect(audit).toContain(
    `workflow_dispatch by GitHub account 123 (outage) for ${target}`,
  );
  expect(audit).toContain(`Live ${BASE}..${target}`);
});

test("a later merge stays pending until its own train", async () => {
  const f = await fixture();
  const first = await f.commit(2);
  const BASE = await f.plan();
  expect(f.execute("deploy", { BASE, MERGE: "yes" }).exitCode).toBe(0);
  expect(await f.plan()).toBe(first);
  expect((await f.live.text()).trim()).toBe(first);
});

test("only specs can wait alone, a test change carries them, and a build without promotion cannot release", async () => {
  const f = await fixture();
  await f.commit(2, "docs/specs/example.md");
  expect(await f.plan()).toBe("");
  await f.commit(3, "tests/example.ts");
  expect(await f.plan()).toBe(f.base);
  expect(
    f.execute("deploy", { BASE: f.base, NO_PROMOTION: "yes" }).exitCode,
  ).not.toBe(0);
  expect(await f.plan()).toBe(f.base);
  expect(await f.summary.text()).toContain("#2");
});

test("a missing production commit cannot become a bootstrap or an implicit rollback", async () => {
  const f = await fixture();
  await f.commit(2);
  await Bun.write(f.live, "a".repeat(40));
  expect(f.execute("plan").exitCode).not.toBe(0);
  expect(await f.builds.exists()).toBe(false);
});
