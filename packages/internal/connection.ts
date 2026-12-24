import type { ConnectorFields } from "./connector";

/**
 * Connecting a service with one button. Three kinds of values are involved:
 *
 * - The server's app is what identifies agent-tools to the service. There is
 *   one for the whole server, and only the owner sets it, on Server setup.
 * - A connection is what one user approved on the service's own page. Nobody
 *   types it in.
 * - Settings are the connector's `fields`. They're optional and per user.
 */

/** By field or name. All plain text, so they can be encrypted or sent on as JSON. */
export type Values = Readonly<Record<string, string>>;

export interface ServerApp {
  /** What Server setup asks for. None of it is ever shown again. */
  readonly fields: ConnectorFields;
  /** The fields that the tools' own client needs. Tools never get the others. */
  readonly forTools: readonly string[];
  /** Throws a ToolError unless the service accepts these. Nothing is saved before that. */
  check(app: Values): Promise<void>;
  /** Set when the service can make the app itself, from a form that the owner sends it. */
  readonly creation?: AppCreation;
}

export interface AppCreation {
  /** Where the form goes, and what's in it. */
  form(addresses: {
    /** Where the hosted app lives. */
    home: string;
    /** Where the service goes with a one-time code once the app is made. */
    created: string;
    /** Where the service goes once a user has connected. */
    connected: string;
    /** Must come back unchanged. */
    state: string;
  }): { action: string; inputs: Values };
  /** Swaps the one-time code for the new app. */
  claim(code: string): Promise<Values>;
}

/** What a browser brings back from the service's page, once its state was checked. */
export interface Answer {
  /** Some services send none. */
  readonly code: string | undefined;
  readonly verifier: string;
  readonly redirectUri: string;
}

/** For services where the server's app is installed on an account, such as a GitHub App or a bot. */
export interface InstalledApp {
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
  /** Disconnecting only forgets the installation here. This is where to remove it for real. */
  readonly managePage: string;
}

export type Connection = InstalledApp;
