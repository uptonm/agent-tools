import {
  API_MOST_BYTES,
  askDevice,
  type Device,
  type DeviceAnswer,
  hasTitle,
  jsonIn,
  makeSure,
  readClaims,
  type SignedIn,
  signInDeadline,
  type Tokens,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";

/** Signing in to a hub, which is a PocketBase server, and staying signed in. */

/** Every version has this title. */
export const isBeszel = hasTitle("Beszel");

const USERS = "/api/collections/users";
const ENDED =
  "The sign-in at Beszel has ended. Sign in again on the Connectors page. It ends when the password changes, and when it wasn't used for some days.";
const WRONG =
  "Beszel rejected the email and password. Check both, and sign in again.";

const grantSchema = z.object({ token: z.string().min(1) });
const claimsSchema = z.object({ id: z.string(), exp: z.number() });
/** With two-factor sign-in, the password alone only gives this. */
const halfwaySchema = z.object({ mfaId: z.string().min(1) });
const sentSchema = z.object({ otpId: z.string().min(1) });
const refusalSchema = z.object({ message: z.string() });

const post = (
  device: Device,
  path: string,
  more: { body?: unknown; headers?: Record<string, string> },
  signal: AbortSignal,
) =>
  askDevice(device, {
    path: `${USERS}/${path}`,
    method: "POST",
    signal,
    maxBytes: API_MOST_BYTES,
    effect: "read",
    ...more,
  });

const tokenIn = (answer: DeviceAnswer): string => {
  const grant = grantSchema.safeParse(jsonIn(answer));
  if (answer.status === 200 && grant.success) return grant.data.token;
  throw new ToolError(
    "upstream",
    `Beszel's sign-in returned ${answer.status} without a token.`,
  );
};

const isRefusal = ({ status }: DeviceAnswer) =>
  [400, 401, 403].includes(status);

/** The user that a token is for. */
export const userOf = (token: string): string | undefined =>
  readClaims(token, claimsSchema)?.id;

/**
 * A token also gets the next one, for as long as it lasts. It's replaced
 * halfway, so one that's used now and then never ends.
 */
function tokensOf(token: string): Tokens {
  const claims = readClaims(token, claimsSchema);
  if (!claims) {
    throw new ToolError(
      "upstream",
      "Beszel sent a token that nobody can read.",
    );
  }
  const left = claims.exp - Date.now() / 1000;
  return { accessToken: token, refreshToken: token, expiresIn: left / 2 };
}

/** The hub's answer to an email and password. */
async function sendPassword(
  device: Device,
  { email, password }: { email: string; password: string },
  signal: AbortSignal,
): Promise<DeviceAnswer> {
  await makeSure(device, isBeszel, signal);
  const body = { identity: email, password };
  return post(device, "auth-with-password", { body }, signal);
}

function toRefusal(answer: DeviceAnswer): ToolError {
  const { data: refusal } = refusalSchema.safeParse(jsonIn(answer));
  return new ToolError(
    "unauthorized",
    /password authentication/i.test(refusal?.message ?? "")
      ? "This Beszel hub has password sign-in turned off, and there is no other way in."
      : WRONG,
  );
}

/** With a password that was saved before only the token was. */
export async function logIn(
  device: Device,
  login: { email: string; password: string },
  signal = signInDeadline(),
): Promise<string> {
  const answer = await sendPassword(device, login, signal);
  if (isRefusal(answer)) throw toRefusal(answer);
  return tokenIn(answer);
}

/** The first step of signing in. A hub with two-factor sign-in then mails a code. */
export async function signIn(
  device: Device,
  login: { email: string; password: string },
): Promise<SignedIn> {
  const signal = signInDeadline();
  const answer = await sendPassword(device, login, signal);
  const halfway = halfwaySchema.safeParse(jsonIn(answer));
  if (answer.status === 401 && halfway.success) {
    const { email } = login;
    const sent = await post(device, "request-otp", { body: { email } }, signal);
    const code = sentSchema.safeParse(jsonIn(sent));
    if (code.success) return { goesOn: { ...halfway.data, ...code.data } };
    throw new ToolError(
      "upstream",
      "Beszel couldn't send a code by email. Check its mail settings, then sign in again.",
    );
  }
  if (isRefusal(answer)) throw toRefusal(answer);
  return tokensOf(tokenIn(answer));
}

/** The second step, with the code from the email. */
export async function signInWithCode(
  device: Device,
  { code, mfaId, otpId }: { code: string; mfaId: string; otpId: string },
): Promise<Tokens> {
  const signal = signInDeadline();
  await makeSure(device, isBeszel, signal);
  const body = { otpId, password: code, mfaId };
  const answer = await post(device, "auth-with-otp", { body }, signal);
  if (answer.status === 429) {
    throw new ToolError(
      "rate_limited",
      "Beszel takes no more codes for now. Start again in a few minutes.",
    );
  }
  if (isRefusal(answer)) {
    throw new ToolError(
      "unauthorized",
      "That code is wrong, or it's too old. Look at the newest email, or start again.",
    );
  }
  return tokensOf(tokenIn(answer));
}

/** A fresh token for one that still works. */
export async function renew(
  device: Device,
  token: string,
  signal = signInDeadline(),
): Promise<Tokens> {
  await makeSure(device, isBeszel, signal);
  const headers = { authorization: token };
  const answer = await post(device, "auth-refresh", { headers }, signal);
  if (isRefusal(answer) || answer.status === 404) {
    throw new ToolError("unauthorized", ENDED);
  }
  return tokensOf(tokenIn(answer));
}
