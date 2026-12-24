import {
  build,
  CALLBACK_PATH,
  type CloudflareClient,
  createCloudflareClient,
  findPlace,
  type Keys,
  nameOf,
  pickHostname,
  remove,
  type Setup,
  setupSignIn,
} from "@agent-tools/cloudflare/home-box";
import {
  type Connector,
  type OAuthClient,
  ToolError,
} from "@agent-tools/internal";
import { findConnector } from "../../calls/check-connector";
import {
  challengeOf,
  createPending,
  type Flow,
  issuerIn,
  keepPending,
  takeCode,
  takePending,
} from "../../connect/pending";
import { hasServerApp, serverAppOf } from "../../connect/saved";
import { findHomeBox } from "../../db/home-box";
import {
  claimSetup,
  noteSetup,
  type SavedSetup,
} from "../../db/home-box-setups";
import { attempt } from "../../server/attempt";
import { ownHost } from "../../server/own-address";
import { findUsableMachine, openPlan, type Plan } from "./plan";

/**
 * One run of the setup with Cloudflare, from the owner's yes to everything being
 * there. It holds a sign-in that may change a lot, so that sign-in never leaves
 * this request: it isn't saved anywhere, and it's ended before the answer.
 */

const FLOW: Flow = {
  name: "home-box",
  // The page is elsewhere, but only the callback needs the cookie.
  path: "/home-box",
  callback: CALLBACK_PATH,
};
const MINUTES_TO_SIGN_IN = 10;

/**
 * Vercel ends a request after 300 seconds, wherever it is. So deleting the last
 * setup and making the new one share the first of these, and undoing has the
 * second to itself. Getting and ending the sign-in take 60 seconds at most, and
 * the first question that the database doesn't answer ends the work.
 */
const WORK_MS = 120_000;
const UNDO_MS = 60_000;
const DATABASE_MS = 10_000;

const refuse = (message: string) => new ToolError("invalid_input", message);

/** Only here, and not for the whole app: elsewhere, waiting for somebody else's lock is fine. */
async function soon<Result>(answer: Promise<Result>): Promise<Result> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    const error = new Error("The database didn't answer in time.");
    timer = setTimeout(() => reject(error), DATABASE_MS);
  });
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}

const note = (...change: Parameters<typeof noteSetup>) =>
  soon(noteSetup(...change));

function cloudflareConnector(): Connector {
  const connector = findConnector("cloudflare");
  if (!connector) throw new Error("Cloudflare isn't in the catalog.");
  return connector;
}

/** Whether this server has the client that the sign-in needs. Without it, nothing offers this setup. */
export const isSetupOffered = (): boolean =>
  hasServerApp(cloudflareConnector());

const clientFor = (redirectUri: string): OAuthClient => ({
  app: serverAppOf(cloudflareConnector()),
  settings: {},
  redirectUri,
});

/** Returns Cloudflare's page to go to. Nothing is made yet. */
export async function startRun(
  userId: string,
  sealedPlan: unknown,
): Promise<string> {
  openPlan(userId, sealedPlan);
  const pending = await createPending(FLOW);
  const { state, verifier, redirectUri } = pending;
  const page = setupSignIn.page(clientFor(redirectUri), {
    state,
    challenge: challengeOf(verifier),
  });
  const tied = { plan: String(sealedPlan) };
  await keepPending(userId, FLOW, { ...pending, tied }, MINUTES_TO_SIGN_IN);
  return page;
}

/** Makes what was planned, or nothing. Throws a ToolError that says what went wrong and what is left. */
export async function finishRun(
  userId: string,
  sent: URLSearchParams,
): Promise<string> {
  const { verifier, redirectUri, tied } = await takePending(
    userId,
    FLOW,
    sent.get("state") ?? "",
  );
  const code = takeCode(sent, "Cloudflare");
  const plan = openPlan(userId, tied?.plan);
  // Before the code is used: using it twice could end the first run's sign-in.
  const last = await soon(claimSetup(userId));
  if (!last) {
    throw refuse("A setup is running already. Look again in a few minutes.");
  }
  try {
    const client = clientFor(redirectUri);
    const answer = { code, issuer: issuerIn(sent), verifier };
    const { tokens, problem } = await signIn(userId, client, answer, last);
    const result = await attempt(async () => {
      if (problem) throw problem;
      const cloudflare = (ms: number) =>
        createCloudflareClient(tokens.accessToken, {
          startAgain: "Start the setup again",
          signal: AbortSignal.timeout(ms),
        });
      await run(userId, cloudflare, plan, last);
    });
    const warning = await setupSignIn.end(client, tokens);
    if (!warning) await attempt(() => noteEnd(userId, last));
    const ending = warning ?? "The sign-in there has ended.";
    if (result.ok) return `Everything is made on Cloudflare. ${ending}`;
    const { code: why, message, preview } = result.error;
    // The activity log only has calls of tools, so this is the only trace. Without Cloudflare's own words.
    console.warn(`The Home Connection setup failed. ${why}: ${message}`);
    throw new ToolError(
      why,
      // Cloudflare's own words come last: they may not end in a full stop.
      [message, ending, preview].filter(Boolean).join(" "),
    );
  } finally {
    // It frees itself a few minutes later too. What happened matters more.
    await attempt(() => note(userId, { busyUntil: null }));
  }
}

/** Notes that this run's sign-in is over. One that an earlier run left open still isn't. */
const noteEnd = (userId: string, { openSignIn }: SavedSetup) =>
  note(userId, { signIn: openSignIn });

/** Notes that there may be a sign-in before there is one, so it's known even if this stops right after. */
async function signIn(
  userId: string,
  client: OAuthClient,
  answer: Parameters<typeof setupSignIn.exchange>[1],
  last: SavedSetup,
) {
  const startedAt = new Date().toISOString();
  await note(userId, { signIn: { startedAt, endsAt: null } });
  const signedIn = await setupSignIn
    .exchange(client, answer)
    .catch(async (error) => {
      const isUnclear = error instanceof ToolError && error.code === "upstream";
      if (!isUnclear) await attempt(() => noteEnd(userId, last));
      throw error;
    });
  const { expiresIn } = signedIn.tokens;
  if (expiresIn !== undefined) {
    const endsAt = new Date(Date.now() + expiresIn * 1000).toISOString();
    // Without this, it still says that there's a sign-in.
    await attempt(() => note(userId, { signIn: { startedAt, endsAt } }));
  }
  return signedIn;
}

async function run(
  userId: string,
  /** Each stops everything it does after this long. */
  cloudflare: (ms: number) => CloudflareClient,
  plan: Plan,
  last: SavedSetup,
): Promise<void> {
  const { machineId, tag, removes } = plan;
  if (await soon(findHomeBox(userId))) {
    throw refuse("There's a Home Connection already. Remove it first.");
  }
  if (!(await soon(findUsableMachine(userId, machineId)))) {
    throw refuse("That machine was revoked. Pick another one.");
  }
  if ((last.made?.tag ?? null) !== removes) {
    throw refuse("Another setup ran since you saw the plan. Look at it again.");
  }
  const client = cloudflare(WORK_MS);
  if (last.made) {
    // From here on it can't become the home box any more.
    await note(userId, { keys: null });
    await remove(client, last.made).catch((error) => {
      throw addTo(error, "Nothing new was made.");
    });
    await note(userId, { made: null });
  }

  const findFree = async () =>
    findPlace(client, plan.hostname ?? (await pickHostname(client, ownHost())));
  const place = await findFree().catch((error) => {
    if (!last.made) throw error;
    throw addTo(error, "The last setup is deleted, and nothing new was made.");
  });
  let made: Setup = { ...place, tag, ids: {} };
  let keys: Partial<Keys> = {};
  await note(userId, { machineId, made, keys });
  try {
    await build(client, made, async (learned) => {
      made = { ...made, ids: { ...made.ids, ...learned.ids } };
      keys = { ...keys, ...learned.keys };
      await note(userId, { made, keys });
    });
  } catch (error) {
    const undone = await attempt(() => remove(cloudflare(UNDO_MS), made));
    // Without an answer, Cloudflare may still finish what it was asked last.
    const isUnclear = error instanceof ToolError && error.code === "upstream";
    const isGone = undone.ok && !isUnclear;
    await attempt(() =>
      note(userId, { keys: null, ...(isGone && { made: null }) }),
    );
    if (isGone) throw addTo(error, "What it had made is deleted again.");
    throw addTo(
      error,
      undone.ok
        ? `What it had made is deleted again. Cloudflare may still finish the last step, so the next setup looks for ${nameOf(tag)} once more.`
        : `Some of what it made may still be on Cloudflare, under the name ${nameOf(tag)}. ${undone.error.message} The next setup deletes it first.`,
    );
  }
}

/** The error with one more sentence, if it's one to show. */
function addTo(error: unknown, more: string): unknown {
  if (!(error instanceof ToolError)) return error;
  const { code, message, preview } = error;
  return new ToolError(code, `${message} ${more}`, { cause: error, preview });
}
