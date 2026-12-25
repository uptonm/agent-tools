import { type Tokens, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { originOf, tokenAddress } from "./address";
import { ask, unexpected } from "./ask";
import { makeSureItsT3Code } from "./recognise";

/**
 * T3 Code's sign-in for apps from outside. It takes no app of ours: each asks
 * for an ID first. It gives an access token for 30 days, and nothing to renew
 * it with. https://github.com/pingdotgg/t3code/blob/main/docs/user/outside-agents.md
 */

/** T3 Code shows it to whoever approves, and in its list of sign-ins. */
const NAME = "Agent Tools";
/** Every access but Read only has it, so it's how to tell. */
const MAY_CHANGE = "orchestration:operate";
const YEAR_SECONDS = 365 * 24 * 60 * 60;

const placesSchema = z.object({
  issuer: z.string(),
  authorization_endpoint: z.string(),
  token_endpoint: z.string(),
  registration_endpoint: z.string(),
  revocation_endpoint: z.string(),
  authorization_response_iss_parameter_supported: z.boolean().default(false),
});

/** Where the steps of a sign-in go. All of it is on the address that the user typed in. */
export interface Places {
  readonly origin: string;
  readonly authorize: string;
  readonly token: string;
  readonly register: string;
  /** Whether it promises to say who sends the browser back. */
  readonly namesItself: boolean;
}

/** Asks T3 Code where its sign-in is, once it's sure that it is T3 Code. */
export async function findPlaces(
  address: string,
  signal: AbortSignal,
): Promise<Places> {
  await makeSureItsT3Code(address, signal);
  const origin = originOf(address);
  const { status, body } = await ask(
    `${origin}/.well-known/oauth-authorization-server`,
    { signal },
  );
  const { data } = placesSchema.safeParse(body);
  if (status !== 200 || !data) throw unexpected(status);
  const authorize = data.authorization_endpoint;
  const token = data.token_endpoint;
  const register = data.registration_endpoint;
  const areItsOwn =
    data.issuer === origin &&
    data.revocation_endpoint === tokenAddress(address, "/oauth/mcp/revoke") &&
    [authorize, token, register].every(
      (place) => URL.parse(place)?.origin === origin,
    );
  if (!areItsOwn) {
    throw new ToolError(
      "upstream",
      "T3 Code wants the sign-in to go to another address than the one you entered. Nothing was sent. Check the address on the Connectors page.",
    );
  }
  const namesItself = data.authorization_response_iss_parameter_supported;
  return { origin, authorize, token, register, namesItself };
}

/**
 * The ID that T3 Code knows this app by. It keeps none: it works the ID out
 * from the name and the address to come back to, and signs it. So asking again
 * gives the same one, and there's nothing to save between two steps.
 */
export async function requestClientId(
  { register }: Places,
  redirectUri: string,
  signal: AbortSignal,
): Promise<string> {
  const { status, body } = await ask(register, {
    body: { client_name: NAME, redirect_uris: [redirectUri] },
    signal,
  });
  const { data } = z.object({ client_id: z.string().min(1) }).safeParse(body);
  if (status === 201 && data) return data.client_id;
  if (status !== 400) throw unexpected(status);
  throw new ToolError(
    "upstream",
    "T3 Code didn't let Agent Tools ask for a sign-in, so nothing was connected. An update of T3 Code may help.",
  );
}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.int().positive().max(YEAR_SECONDS),
  scope: z.string(),
});

/** Swaps the code that the browser brought back for a token. The code works once, for a minute. */
export async function requestToken(
  { origin, token }: Places,
  answer: {
    clientId: string;
    code: string;
    verifier: string;
    redirectUri: string;
  },
  signal: AbortSignal,
): Promise<Tokens & { mayChange: boolean }> {
  const { status, body } = await ask(token, {
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: answer.clientId,
      code: answer.code,
      code_verifier: answer.verifier,
      redirect_uri: answer.redirectUri,
      resource: `${origin}/mcp`,
    }),
    signal,
  });
  if (status === 400) {
    throw new ToolError(
      "unauthorized",
      "T3 Code didn't accept this sign-in. It only waits a minute after you approve. Press Connect again.",
    );
  }
  const { data } = tokenSchema.safeParse(body);
  if (status !== 200 || !data) throw unexpected(status);
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in,
    mayChange: data.scope.split(" ").includes(MAY_CHANGE),
  };
}

/** Ends a sign-in at T3 Code. One that ended already counts as done there too. */
export async function endToken(
  address: string,
  token: string,
  signal: AbortSignal,
): Promise<void> {
  await makeSureItsT3Code(address, signal);
  const { status } = await ask(tokenAddress(address, "/oauth/mcp/revoke"), {
    body: new URLSearchParams({ token }),
    signal,
  });
  if (status < 200 || status > 299) throw unexpected(status);
}
