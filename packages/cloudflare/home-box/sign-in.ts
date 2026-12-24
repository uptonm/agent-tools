import type { Answer, OAuthClient, Tokens } from "@agent-tools/internal";
import { end, exchange, signInPage } from "../oauth";
import { SETUP_REQUEST, SETUP_SCOPES } from "../scopes";

/** Where Cloudflare sends the browser back to, in the hosted app. It's registered there, so it stays, whatever the page is called. */
export const CALLBACK_PATH = "/home-box/cloudflare/callback";

/**
 * A sign-in of its own, for one run. It may change more than the tools may, so
 * it's never kept: there's no refresh token, and whoever gets the access token
 * ends it once the run is over.
 */
export const setupSignIn = {
  page: (client: OAuthClient, ask: { state: string; challenge: string }) =>
    signInPage(client, ask, { scopes: SETUP_REQUEST, isKept: false }),
  /** Only insists on what's needed: a permission to write may be given without the one to read. */
  exchange: (
    client: OAuthClient,
    answer: Pick<Answer, "issuer" | "verifier"> & { code: string },
  ) => exchange(client, answer, SETUP_SCOPES),
  /** Returns what to tell the owner when Cloudflare didn't confirm it. */
  end: ({ app }: OAuthClient, tokens: Tokens) => end(app, tokens),
};
