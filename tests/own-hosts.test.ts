import { expect, test } from "bun:test";
import { join } from "node:path";

/** Which names the hosted app says it depends on. In a process of its own, because it reads the environment once. */
function run(code: string, env: Record<string, string | undefined>) {
  const key = `pk_live_${Buffer.from("clerk.example.com$").toString("base64")}`;
  const { stdout, stderr } = Bun.spawnSync([process.execPath, "-e", code], {
    cwd: join(import.meta.dir, "../apps/mcp"),
    env: {
      PATH: process.env.PATH,
      DATABASE_URL: "postgres://nobody@localhost:1/none",
      KEY_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
      OWNER_USER_ID: "user_owner",
      CLERK_CLI_CLIENT_ID: "cli",
      NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: key,
      ...env,
    },
  });
  return stdout.toString() || stderr.toString();
}

test("without a domain of its own, the server says so instead of guessing", () => {
  const code = `
    import { ownHosts } from "./own-hosts";
    await ownHosts("user_owner").catch(({ code, message }) => console.log(code, message));`;
  for (const env of [
    {},
    { VERCEL_PROJECT_PRODUCTION_URL: "agent-tools.vercel.app" },
  ]) {
    expect(run(code, env)).toStartWith(
      "internal This server doesn't know its own address",
    );
  }
});

// The second is an app of its own at Clerk, next to another one that has the shorter domain.
test.each(["example.com", "tools.example.com"])(
  "signing in depends on every name that Clerk uses in our domain, %s",
  (domain) => {
    const code = `
    import { clerkHosts } from "./auth/clerk";
    console.log(clerkHosts().join(" "));`;
    const key = Buffer.from(`clerk.${domain}$`).toString("base64");
    expect(
      run(code, { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: `pk_live_${key}` }),
    ).toBe(
      `clerk.${domain} accounts.${domain} clkmail.${domain} clk._domainkey.${domain} clk2._domainkey.${domain} _dmarc.${domain}\n`,
    );
  },
);

test("signing in also depends on the site that has the sign-in page", () => {
  const code = `
    import { clerkHosts } from "./auth/clerk";
    console.log(clerkHosts().at(-1));`;
  const NEXT_PUBLIC_CLERK_SIGN_IN_URL = "https://auth.example.com/sign-in";
  expect(run(code, { NEXT_PUBLIC_CLERK_SIGN_IN_URL })).toBe(
    "auth.example.com\n",
  );
});

test.each(["auth.example.com/sign-in", "auth.example.com:443", "/sign-in"])(
  "when the sign-in page's address can't be read, the server doesn't go on without it: %s",
  (page) => {
    const code = `
    import { ownHosts } from "./own-hosts";
    await ownHosts("user_owner").catch(({ code, message }) => console.log(code, message));`;
    const env = {
      VERCEL_PROJECT_PRODUCTION_URL: "tools.example.com",
      NEXT_PUBLIC_CLERK_SIGN_IN_URL: page,
    };
    expect(run(code, env)).toStartWith(
      "internal NEXT_PUBLIC_CLERK_SIGN_IN_URL isn't an address",
    );
  },
);

test("only a session from exactly the sign-in page is renewed without asking", () => {
  const leadsTo = (madeFor: string, page: string | undefined) =>
    run(
      `
    import { NextRequest } from "next/server";
    import { detourFor } from "./renew";
    const request = new NextRequest("https://tools.example.com/activity");
    try {
      console.log(detourFor(request, ${JSON.stringify(madeFor)}).headers.get("location"));
    } catch ({ message }) {
      console.log(message);
    }`,
      {
        VERCEL_PROJECT_PRODUCTION_URL: "tools.example.com",
        NEXT_PUBLIC_CLERK_SIGN_IN_URL: page,
      },
    ).trim();
  const renews = "https://tools.example.com/renew?to=%2Factivity";
  const page = "https://auth.example.com/sign-in";
  expect(leadsTo("https://auth.example.com", page)).toBe(renews);
  for (const [madeFor, setting] of [
    ["https://auth.example.com", undefined],
    ["https://auth.example.com", ""],
    ["undefined", undefined],
    ["https://auth.example.com/", page],
    ["https://auth.example.com/sign-in", page],
    ["https://auth.example.com:8443", page],
    ["http://auth.example.com", page],
    ["https://auth.example.com.evil.example", page],
  ] as const) {
    expect(leadsTo(madeFor, setting)).toBe(`${renews}&ask=1`);
  }
  // Then no page opens at all, and check-clerk.ts stops the deploy before that.
  expect(
    leadsTo("http://auth.example.com", "http://auth.example.com/sign-in"),
  ).toStartWith("NEXT_PUBLIC_CLERK_SIGN_IN_URL isn't an address");
});
