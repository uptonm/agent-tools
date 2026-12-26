import {
  type OAuthSignIn,
  signInDeadline,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { originOf } from "./address";
import { signInEnded } from "./refusals";
import { endToken, findPlaces, requestClientId, requestToken } from "./sign-in";

const addressIn = ({ address = "" }: Values) => address;

const notFromThere = () =>
  new ToolError(
    "unauthorized",
    "T3 Code was not connected, because the answer didn't come from the address you entered. Press Connect again.",
  );

/** Signing in at the user's own T3 Code. */
export const connection: OAuthSignIn = {
  kind: "oauth",
  pageNote:
    "T3 Code asks how much Agent Tools may do there. Pick Auto. Every worker can then change files, run commands, push code and open pull requests on that machine without asking you. A check that comes with its model stops most of what looks dangerous, but not everything. If that machine is signed in to GitHub, a worker can merge approved work once its pull request checks pass. Owner-only changes still wait for the owner. Whoever has this sign-in can start agents there, read every thread, and merge the pull requests that T3 Code can. It ends after 30 days, and then you connect again.",

  async signInPage({ settings, redirectUri }, { state, challenge }) {
    const signal = signInDeadline();
    const places = await findPlaces(addressIn(settings), signal);
    const clientId = await requestClientId(places, redirectUri, signal);
    const page = new URL(places.authorize);
    page.search = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource: `${places.origin}/mcp`,
    }).toString();
    return page.href;
  },

  async exchange({ settings, redirectUri }, { code, issuer, verifier }) {
    const address = addressIn(settings);
    if (issuer !== undefined && issuer !== originOf(address)) {
      throw notFromThere();
    }
    const signal = signInDeadline();
    const places = await findPlaces(address, signal);
    if (places.namesItself && issuer === undefined) throw notFromThere();
    const clientId = await requestClientId(places, redirectUri, signal);
    const { mayChange, ...tokens } = await requestToken(
      places,
      { clientId, code, verifier, redirectUri },
      signal,
    );
    if (mayChange) return tokens;
    // Nobody will use it. If T3 Code can't be told, it's still one that may only read, and ends by itself.
    await endToken(address, tokens.accessToken, signal).catch(() => {});
    throw new ToolError(
      "unauthorized",
      "T3 Code was not connected, because Read only was picked there, and that can't start anything. Press Connect again and pick Auto.",
    );
  },

  /** T3 Code gives nothing to renew a sign-in with, so nobody calls this. */
  async refresh() {
    throw signInEnded();
  },

  revoke: ({ settings }, { accessToken }) =>
    endToken(addressIn(settings), accessToken, signInDeadline()),
};
