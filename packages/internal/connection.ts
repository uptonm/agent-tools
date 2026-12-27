import { z } from "zod";
import type { ConnectorField, ConnectorFields } from "./connector";

/**
 * Connecting a service with one button. Three kinds of values are involved:
 *
 * - The server's app is what identifies agent-tools to the service. There is
 *   one for the whole server, set where it's deployed. No page asks for it.
 * - A connection is what one user approved on the service's own page. Nobody
 *   types it in.
 * - Settings are the connector's `fields`, per user. Nearly always optional.
 */

/** By field or name. All plain text, so they can be encrypted or sent on as JSON. */
export type Values = Readonly<Record<string, string>>;

export interface ServerApp {
  /** The names of its values. Each is a setting of the hosted app: `clientId` of Linear's is `LINEAR_CLIENT_ID`. */
  readonly fields: readonly string[];
  /** The fields that the tools' own client needs. Tools never get the others. */
  readonly forTools: readonly string[];
  /**
   * Asks the service whether these are right, before a deploy goes live.
   * Throws AppRefused when the service itself says they aren't, which stops the
   * deploy. After any other error, the deploy goes on and says they weren't checked.
   */
  check(app: Values): Promise<void>;
}

/** What a browser brings back from the service's page, once it's sure that this browser asked for it. */
export interface Answer {
  /** Some services send none. */
  readonly code: string | undefined;
  /** Who says it sent the code, from services that say so. Check it against the service's own: RFC 9207. */
  readonly issuer: string | undefined;
  readonly verifier: string;
  readonly redirectUri: string;
}

interface Shared {
  /**
   * What looks odd on the service's own page, or is easy to get wrong there.
   * The user reads it before they go.
   */
  readonly pageNote?: string;
  /**
   * For a service that asked for a key before it had a Connect button: the
   * saved fields that tools get until the user connects. They aren't in
   * `fields`, so nobody is asked for them again.
   */
  readonly oldFields?: readonly string[];
  /**
   * For a service that can still be connected without the server's app. While
   * the app isn't set, there's no Connect button, and the page asks for these
   * next to `fields`. Without this, the service isn't offered then. Name them
   * in `oldFields` too, so they keep working once the app is set.
   */
  readonly byHand?: ConnectorFields;
}

/** For services where the server's app is installed on an account, such as a GitHub App or a bot. */
export interface InstalledApp extends Shared {
  readonly kind: "installed";
  readonly app: ServerApp;
  /** The service's page where the user installs the app. */
  installPage(
    app: Values,
    pending: { state: string; redirectUri: string },
  ): Promise<string>;
  /**
   * Finds where the app is installed. Undefined when it isn't yet. Called
   * without an answer to look for one that's there already.
   *
   * Whatever else the browser brought back can be made up, so it isn't here:
   * the ID must come from the service, asked with the app's own credential or
   * with the answer's code.
   */
  find(app: Values, answer?: Answer): Promise<Values | undefined>;
  /**
   * For a service that may leave the state out when it sends the browser back.
   * Without this, such an answer is refused. A state that does come back has to
   * be right either way.
   *
   * The state says that the answer belongs to this browser's own Connect. In
   * its place, `find` must then refuse every installation but one on the
   * account that the server's app names, and the service has to say whose it is.
   */
  readonly mayLeaveOutState?: true;
  /**
   * For a service that only finishes once the browser went on to the `next` in
   * its answer, such as one that opens a window for this. The start of every
   * such address, as an origin. Any other `next` is ignored.
   */
  readonly nextOrigin?: string;
  /** Disconnecting only forgets the installation here. This is where to remove it for real. */
  readonly managePage: string;
  /** For a service where the user picks here, on its page, what the tools get to. Left out, it's all that the app does. */
  readonly picks?: Picks;
}

/** One thing that the app can see at the service, such as a repo. */
export interface Pickable {
  /** The service's own, which stays when it gets another name. Without a comma. */
  readonly id: string;
  readonly name: string;
  /** What the user should know about it, in a word: "Archived". */
  readonly marks: readonly string[];
}

/**
 * What the app can see, with a switch for each. Everything starts off, also
 * what's new there. The service's own list stays the outer limit.
 */
export interface Picks {
  /** What one of them is called: "repo". */
  readonly noun: string;
  /** The value that tells the tools what's on: the IDs with commas between them, and empty for nothing. They get it for each call, as it is then. */
  readonly field: string;
  /** How many the service can limit a key to. */
  readonly most: number;
  /** All that the app can see. For the user's own page, and for nothing else. */
  list(app: Values, connection: Values): Promise<readonly Pickable[]>;
}

/** What a service hands out for a sign-in. Plain, so it can also come from the home box. */
export const tokensSchema = z.object({
  accessToken: z.string().min(1),
  /** Left out by a service that keeps the one it gave before. */
  refreshToken: z.string().optional(),
  /** In seconds. Left out when the access token doesn't expire. */
  expiresIn: z.number().optional(),
  /** OAuth scopes that the service granted, for a connector that checks them. */
  grantedScopes: z.string().optional(),
});
export type Tokens = Readonly<z.output<typeof tokensSchema>>;

/** Who asks the service for tokens. */
export interface OAuthClient {
  /** Empty for a service that needs no app of the server's. */
  readonly app: Values;
  /** What the user typed in, such as the address of their own server. */
  readonly settings: Values;
  /** Where the service sends the browser back to. The same in every step of one sign-in. */
  readonly redirectUri: string;
}

/**
 * For services where the user signs in and approves access, with OAuth. The
 * hosted app keeps the state, the PKCE verifier and the tokens. It refreshes
 * them too, one call at a time. Tools only ever get `accessToken`.
 *
 * A sign-in stays with the addresses it was made with: see `isAddress`. Once
 * the user changes one, nothing is sent to either place until they connect
 * again.
 *
 * The steps throw a ToolError when the service refuses.
 */
export interface OAuthSignIn extends Shared {
  readonly kind: "oauth";
  /** Left out when the service knows its clients by address alone, such as Home Assistant. */
  readonly app?: ServerApp;
  /**
   * The service's page where the user approves. `challenge` is the verifier's
   * SHA-256, for PKCE. A service that has to be asked for something first gets
   * a time limit, because the user waits. When it fails, nothing is kept.
   */
  signInPage(
    client: OAuthClient,
    ask: {
      state: string;
      challenge: string;
      additionalScopes?: readonly string[];
    },
  ): string | Promise<string>;
  /** Swaps the one-time code for tokens. */
  exchange(
    client: OAuthClient,
    answer: Pick<Answer, "issuer" | "verifier"> & {
      code: string;
      requestedScope?: string;
      existingScopes?: readonly string[];
    },
  ): Promise<Tokens>;
  refresh(client: OAuthClient, refreshToken: string): Promise<Tokens>;
  /** Ends the sign-in at the service. One that already ended counts as done. */
  revoke(
    client: OAuthClient,
    tokens: Pick<Tokens, "accessToken" | "refreshToken">,
  ): Promise<void>;
}

/** What came of a password: tokens, or what to go on with once the user has the code that the service sent them. */
export const signedInSchema = z.union([
  tokensSchema,
  z.object({ goesOn: z.record(z.string(), z.string()) }),
]);
export type SignedIn = z.output<typeof signedInSchema>;

/**
 * For a service at home that only knows passwords, and has no page to approve
 * access on. The user types theirs in once, here. It goes to the service and
 * is never saved. What's kept is the token that the service gives for it, the
 * same way as an OAuth sign-in's.
 */
export interface PasswordSignIn extends Shared {
  readonly kind: "password";
  readonly app?: undefined;
  /** What the user types in. */
  readonly asks: ConnectorFields;
  /** What they type in after that, when the service sent them a code. */
  readonly code?: ConnectorField;
  /** When the token ends, for a person: "It lasts until you change your password." */
  readonly ends: string;
  /** What agents can still see without a sign-in, once the user entered something else. */
  readonly without?: {
    /** The settings it takes. */
    readonly fields: readonly string[];
    /** What that is: "its status page". */
    readonly what: string;
  };
  /** `entered` has what `asks` names. Or the `code`, together with what `goesOn` was. */
  logIn(settings: Values, entered: Values): Promise<SignedIn>;
  /** Left out when the token doesn't expire. */
  refresh?: OAuthSignIn["refresh"];
}

export type Connection = InstalledApp | OAuthSignIn | PasswordSignIn;

/** The steps of a sign-in that talk to the service, for one that only the home network reaches. */
export type SignInSteps =
  | Pick<OAuthSignIn, "exchange" | "refresh" | "revoke">
  | Pick<PasswordSignIn, "logIn" | "refresh">;
