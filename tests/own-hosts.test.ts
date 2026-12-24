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
