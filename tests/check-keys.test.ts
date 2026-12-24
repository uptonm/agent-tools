import { expect, test } from "bun:test";
import { join } from "node:path";
import { makePushKeys } from "./fake-push-server";

/** The check that a deploy runs first: do the two settings for notifications belong together? */

const keys = makePushKeys();

async function check(settings: Record<string, string>) {
  const child = Bun.spawn([process.execPath, "notify/check-keys.ts"], {
    cwd: join(import.meta.dir, "../apps/mcp"),
    env: { PATH: process.env.PATH, ...settings },
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = await new Response(child.stdout).text();
  const output = stdout + (await new Response(child.stderr).text());
  for (const value of Object.values(settings)) {
    if (value.trim()) expect(output).not.toContain(value.trim());
  }
  return { stdout: stdout.trim(), exitCode: await child.exited };
}

const { WEB_PUSH_PUBLIC_KEY, WEB_PUSH_PRIVATE_KEY } = keys;

test("a pair that fits is right, and so is none", async () => {
  const right = { stdout: "Notifications: right.", exitCode: 0 };
  expect(await check(keys)).toEqual(right);
  const pasted = { ...keys, WEB_PUSH_PRIVATE_KEY: `${WEB_PUSH_PRIVATE_KEY}\n` };
  expect(await check(pasted)).toEqual(right);
  const none = {
    stdout: "Notifications: not set, so this site sends none.",
    exitCode: 0,
  };
  expect(await check({})).toEqual(none);
  expect(await check({ WEB_PUSH_PUBLIC_KEY: " " })).toEqual(none);
});

test("one of the two, or two that don't fit, stop the deploy", async () => {
  const other = makePushKeys();
  for (const [settings, says] of [
    [{ WEB_PUSH_PUBLIC_KEY }, "WEB_PUSH_PRIVATE_KEY isn't set."],
    [{ WEB_PUSH_PRIVATE_KEY }, "WEB_PUSH_PUBLIC_KEY isn't set."],
    [
      { ...keys, WEB_PUSH_PUBLIC_KEY: other.WEB_PUSH_PUBLIC_KEY },
      "WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY don't belong together.",
    ],
    [
      { ...keys, WEB_PUSH_PRIVATE_KEY: "not a key" },
      "WEB_PUSH_PUBLIC_KEY and WEB_PUSH_PRIVATE_KEY don't belong together.",
    ],
  ] as const) {
    expect(await check(settings)).toEqual({
      stdout: `Notifications: WRONG. ${says}`,
      exitCode: 1,
    });
  }
});
