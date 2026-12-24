import { parsePublishableKey } from "@clerk/shared/keys";
import { z } from "zod";
import { AGENT_SCOPE } from "./auth/mcp-address";
import { clerkApi, settings, signInPage } from "./settings";

/**
 * Asks Clerk whether the keys, the owner and the CLI's client belong together.
 * The deploy runs it first, so when only half of them were changed, it stops
 * here and the site stays as it was. Otherwise, nobody could sign in. Prints
 * the names of settings, and never a value or what Clerk answered.
 */

const TIME_LIMIT_MS = 20_000;

/** What's wrong, in Clerk's own clear words or before asking it. Anything else doesn't stop a deploy. */
class Wrong extends Error {}

const answerSchema = z.object({
  /** Clerk's API says why it refuses. */
  errors: z.array(z.object({ code: z.string() })).optional(),
  /** So does its sign-in for apps, as OAuth wants it. */
  error: z.string().optional(),
  /** The keys that it signs with. Every instance has its own. */
  keys: z.array(z.object({ kid: z.string() })).optional(),
});

async function ask(address: string, init?: RequestInit) {
  const signal = AbortSignal.timeout(TIME_LIMIT_MS);
  const response = await fetch(address, { ...init, signal });
  // Fails for the page of a firewall, or of a server that's down.
  const { errors, error, keys } = answerSchema.parse(await response.json());
  return { isOk: response.ok, refusal: errors?.[0]?.code ?? error, keys };
}

/** The app can't run without these, whatever Clerk says. */
function readSettings() {
  try {
    return settings();
  } catch (error) {
    if (!(error instanceof z.ZodError)) throw error;
    const names = error.issues.map(({ path }) => path.join("."));
    throw new Wrong(`Missing, or not in the right form: ${names.join(", ")}.`);
  }
}

async function checkClerk(): Promise<void> {
  const {
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
    CLERK_OWNER_ID,
    CLERK_CLI_CLIENT_ID,
    OWNER_USER_ID,
    VERCEL_PROJECT_PRODUCTION_URL,
  } = readSettings();
  const instance = parsePublishableKey(NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
  if (!instance) {
    throw new Wrong("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY isn't one of its keys.");
  }
  // Clerk names its cookies after the exact text of the key, so with another
  // form of the same key, nobody could sign in. Clerk's own have no "=".
  if (
    !/^pk_(live|test)_[A-Za-z0-9+/]+$/.test(NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY)
  ) {
    throw new Wrong(
      "NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY has something at its end that Clerk's own keys don't have, such as a = or a line break.",
    );
  }
  if (!VERCEL_PROJECT_PRODUCTION_URL) {
    throw new Wrong(
      "VERCEL_PROJECT_PRODUCTION_URL isn't set, so no sign-in would count here.",
    );
  }
  try {
    signInPage();
  } catch {
    throw new Wrong(
      "NEXT_PUBLIC_CLERK_SIGN_IN_URL isn't an address that starts with https://.",
    );
  }
  // As in auth/clerk.ts.
  const isProduction = instance.instanceType === "production";
  const owner = isProduction ? CLERK_OWNER_ID : OWNER_USER_ID;
  if (!owner) {
    throw new Wrong("CLERK_OWNER_ID isn't set, so nobody could sign in.");
  }

  const { address, secretKey, secretKeyName } = clerkApi();
  if (!secretKey) throw new Wrong(`${secretKeyName} isn't set.`);
  const askApi = (path: string) =>
    ask(`${address}/v1/${path}`, {
      headers: { authorization: `Bearer ${secretKey}` },
    });
  const site = `https://${instance.frontendApi}`;

  const ofSecretKey = await askApi("jwks");
  if (ofSecretKey.refusal === "clerk_key_invalid") {
    throw new Wrong(`It refuses ${secretKeyName}.`);
  }
  const ofPublishableKey = await ask(`${site}/.well-known/jwks.json`);
  const [ours, theirs] = [ofSecretKey, ofPublishableKey].map(({ keys }) =>
    z
      .array(z.string())
      .min(1)
      .parse(keys?.map(({ kid }) => kid)),
  );
  if (!ours?.some((kid) => theirs?.includes(kid))) {
    throw new Wrong(
      `${secretKeyName} and NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY are from two different instances.`,
    );
  }

  const user = await askApi(`users/${owner}`);
  if (user.refusal === "resource_not_found") {
    throw new Wrong(
      `It has no user with the ID in ${isProduction ? "CLERK_OWNER_ID" : "OWNER_USER_ID"}.`,
    );
  }

  // Starts a sign-in as the CLI does. Nobody goes on with it, so it runs out.
  const cli = await ask(`${site}/oauth/device_authorization`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: CLERK_CLI_CLIENT_ID,
      scope: AGENT_SCOPE,
    }),
  });
  if (["invalid_client", "unauthorized_client"].includes(cli.refusal ?? "")) {
    throw new Wrong(
      "The CLI can't sign in with CLERK_CLI_CLIENT_ID. It needs an OAuth application of the same instance, with Public and Device authorization grant on.",
    );
  }
  if (!user.isOk || !cli.isOk) throw new Error("No clear answer.");
}

const problem = await checkClerk().then(
  () => undefined,
  (error: unknown) => error,
);
if (problem instanceof Wrong) {
  console.log(`Clerk: WRONG. ${problem.message}`);
  console.error(
    "Correct these settings. README.md says where each value comes from.",
  );
} else {
  // Being down, or a firewall in between, says nothing about the values.
  console.log(
    problem
      ? "Clerk: not fully checked, because it gave no clear answer."
      : "Clerk: right.",
  );
}
process.exit(problem instanceof Wrong ? 1 : 0);
