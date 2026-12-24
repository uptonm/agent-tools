import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APP_HOST, CLERK_OWNER, OWNER, startFakeClerk } from "./fake-clerk";

/** The check that a deploy runs first: do the settings for Clerk belong together? */

let folder: string;
let development: ReturnType<typeof startFakeClerk>;
let production: ReturnType<typeof startFakeClerk>;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "agent-tools-check-clerk-"));
  const newFolder = () => mkdtemp(join(folder, "clerk-"));
  development = startFakeClerk(await newFolder(), { isDevelopment: true });
  production = startFakeClerk(await newFolder());
});

afterAll(async () => {
  await Promise.all([development.stop(), production.stop()]);
  await rm(folder, { recursive: true });
});

/** The settings of a deploy, changed by `changes`. Undefined removes one. */
async function check(
  { env, certificate }: typeof production,
  changes: Record<string, string | undefined> = {},
) {
  const settings: Record<string, string | undefined> = {
    ...env,
    DATABASE_URL: "postgres://nobody@localhost:1/none",
    KEY_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
    VERCEL_PROJECT_PRODUCTION_URL: APP_HOST,
    ...changes,
  };
  const child = Bun.spawn([process.execPath, "check-clerk.ts"], {
    cwd: join(import.meta.dir, "../apps/mcp"),
    env: {
      PATH: process.env.PATH,
      NODE_EXTRA_CA_CERTS: certificate,
      ...settings,
    },
    stdout: "pipe",
    stderr: "pipe",
  });
  const stdout = await new Response(child.stdout).text();
  const output = stdout + (await new Response(child.stderr).text());
  for (const [name, value] of Object.entries(settings)) {
    // The address of Clerk's API is no setting of ours.
    if (value?.trim() && name !== "CLERK_API_URL") {
      expect(output).not.toContain(value.trim());
    }
  }
  return { stdout: stdout.trim(), exitCode: await child.exited };
}

const RIGHT = { stdout: "Clerk: right.", exitCode: 0 };
const UNCLEAR = {
  stdout: "Clerk: not fully checked, because it gave no clear answer.",
  exitCode: 0,
};
const wrong = (says: string) => ({
  stdout: expect.stringMatching(new RegExp(`^Clerk: WRONG\\. .*${says}`)),
  exitCode: 1,
});

test("settings that belong together are right, at either instance", async () => {
  expect(await check(development)).toEqual(RIGHT);
  expect(await check(production)).toEqual(RIGHT);
  // Left behind on the way back. It doesn't count there.
  const leftBehind = { CLERK_OWNER_ID: CLERK_OWNER };
  expect(await check(development, leftBehind)).toEqual(RIGHT);
});

test("only the secret key that belongs to the publishable key counts", async () => {
  for (const [instance, itsName, otherName] of [
    [production, "CLERK_SECRET_KEY", "CLERK_DEVELOPMENT_SECRET_KEY"],
    [development, "CLERK_DEVELOPMENT_SECRET_KEY", "CLERK_SECRET_KEY"],
  ] as const) {
    for (const other of [undefined, "sk_other"]) {
      expect(await check(instance, { [otherName]: other })).toEqual(RIGHT);
    }
    const pasted = `${instance.env[itsName]}\n`;
    expect(await check(instance, { [itsName]: pasted })).toEqual(RIGHT);

    for (const missing of [undefined, "", "\n"]) {
      expect(await check(instance, { [itsName]: missing })).toEqual(
        wrong(`${itsName} isn't set`),
      );
    }
    expect(await check(instance, { [itsName]: "sk_other" })).toEqual(
      wrong(`refuses ${itsName}`),
    );
    // Clerk knows by the key which instance is meant. The fakes each have an address of their own.
    const another = instance === production ? development : production;
    const { CLERK_API_URL } = another.env;
    const key = another.env[otherName];
    expect(await check(instance, { CLERK_API_URL, [itsName]: key })).toEqual(
      wrong(`${itsName} and .* are from two different instances`),
    );
  }
});

test("a move to the other instance that's only half made stops the deploy", async () => {
  for (const [changes, says] of [
    [{ CLERK_OWNER_ID: undefined }, "CLERK_OWNER_ID isn't set"],
    [{ CLERK_OWNER_ID: OWNER }, "no user with the ID in CLERK_OWNER_ID"],
    [{ CLERK_CLI_CLIENT_ID: "old" }, "with CLERK_CLI_CLIENT_ID"],
  ] as const) {
    expect(await check(production, changes)).toEqual(wrong(says));
  }
});

test("another form of the same publishable key is refused, because nobody could sign in", async () => {
  for (const instance of [development, production]) {
    const key = instance.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
    for (const end of ["=", "==", "\n", " "]) {
      const NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = `${key}${end}`;
      expect(
        await check(instance, { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY }),
      ).toEqual(wrong("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY (has|isn't)"));
    }
  }
});

test("a setting that the app can't run without stops the deploy too", async () => {
  for (const name of [
    "VERCEL_PROJECT_PRODUCTION_URL",
    "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY",
    "KEY_ENCRYPTION_KEY",
    "OWNER_USER_ID",
  ]) {
    expect(await check(production, { [name]: undefined })).toEqual(wrong(name));
  }
  const NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = "pk_live_nothing";
  expect(
    await check(production, { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY }),
  ).toEqual(wrong("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY isn't one of its keys"));
  const NEXT_PUBLIC_CLERK_SIGN_IN_URL = "auth.example.com/sign-in";
  expect(await check(production, { NEXT_PUBLIC_CLERK_SIGN_IN_URL })).toEqual(
    wrong("NEXT_PUBLIC_CLERK_SIGN_IN_URL isn't an address"),
  );
});

test("Clerk being down, or a firewall in front of it, doesn't stop a deploy", async () => {
  production.setDown(true);
  expect(await check(production)).toEqual(UNCLEAR);
  production.setDown(false);

  const nowhere = { CLERK_API_URL: "http://127.0.0.1:1" };
  expect(await check(production, nowhere)).toEqual(UNCLEAR);

  for (const [status, body] of [
    [403, "<!DOCTYPE html><title>Access denied</title>"],
    [403, JSON.stringify({ error: "forbidden" })],
    [429, JSON.stringify({ errors: [{ code: "too_many_requests" }] })],
    [200, "{}"],
  ] as const) {
    const firewall = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch: () => new Response(body, { status }),
    });
    const CLERK_API_URL = firewall.url.origin;
    expect(await check(production, { CLERK_API_URL })).toEqual(UNCLEAR);
    await firewall.stop(true);
  }
});
