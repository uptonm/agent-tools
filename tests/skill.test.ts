import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";

const CLI = join(import.meta.dir, "../apps/cli/index.ts");
const CLAUDE = ".claude/skills/agent-tools/SKILL.md";
const CODEX = ".agents/skills/agent-tools/SKILL.md";

let home: string;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "agent-tools-skill-"));
});
afterEach(() => rm(home, { recursive: true }));

function run(...argv: string[]) {
  const child = Bun.spawnSync([process.execPath, CLI, ...argv], {
    env: { PATH: process.env.PATH, HOME: home },
  });
  return {
    exitCode: child.exitCode,
    stdout: child.stdout.toString(),
    stderr: child.stderr.toString(),
  };
}
const read = (file: string) =>
  readFile(join(home, file), "utf8").catch(() => undefined);

test("it tells the agents that are on the machine, and no others", async () => {
  expect(run("skill")).toMatchObject({
    exitCode: 1,
    stderr:
      "not_found: Neither Claude Code nor Codex has been used on this machine yet, so there's nobody to tell.\n",
  });
  await mkdir(join(home, ".claude"));
  expect(run("skill")).toEqual({
    exitCode: 0,
    stdout: "Claude Code can now find agent-tools.\n",
    stderr: "",
  });
  const text = await read(CLAUDE);
  expect(text).toStartWith("---\nname: agent-tools\ndescription: ");
  expect(text).toContain(`it's at \`${process.execPath}\``);
  expect(await read(CODEX)).toBeUndefined();

  await mkdir(join(home, ".codex"));
  expect(run("skill").stdout).toBe(
    "Claude Code and Codex can now find agent-tools.\n",
  );
  expect(await read(CODEX)).toBe(text ?? "");
});

test("--update renews a skill, and doesn't bring back a deleted one", async () => {
  await mkdir(join(home, ".claude"));
  await mkdir(join(home, ".codex"));
  run("skill");
  const text = await read(CLAUDE);
  await writeFile(join(home, CLAUDE), "old");
  await rm(join(home, CODEX));
  expect(run("skill", "--update")).toMatchObject({ exitCode: 0, stdout: "" });
  expect(await read(CLAUDE)).toBe(text ?? "");
  expect(await read(CODEX)).toBeUndefined();
});

test("its description names every service, because that's all an agent reads at first", async () => {
  await mkdir(join(home, ".claude"));
  run("skill");
  const description = (await read(CLAUDE))?.match(/^description: (.*)$/m)?.[1];
  for (const { label } of connectors) expect(description).toContain(label);
  // Claude Code cuts it off here.
  expect(description?.length).toBeLessThan(1024);
});

test("help goes from the services to one tool", () => {
  const overview = run("--help").stdout;
  expect(overview).toContain("  graphite (");
  expect(overview).not.toContain("list-branches");
  expect(run().stdout).toBe(overview);

  const service = run("graphite", "--help").stdout;
  expect(service).toContain("  list-branches\n");
  expect(run("graphite").stdout).toBe(service);

  const tool = run("tts", "synthesize-speech", "--help").stdout;
  expect(tool).toStartWith(
    "Usage: agent-tools tts synthesize-speech --text <string>",
  );
  expect(tool).toContain("\n  --out\n      Where to save the file.");

  expect(run("graphite", "list-branchs")).toMatchObject({
    exitCode: 1,
    stderr: `invalid_input: There's no graphite list-branchs.\n\n${service}`,
  });
  // Nobody knows the hosted app's services before the sign-in.
  expect(run("linear").stderr).toStartWith("signed_out:");
});
