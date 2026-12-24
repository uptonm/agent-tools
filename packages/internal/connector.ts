import type { Connection } from "./connection";
import { ToolError } from "./errors";
import type { Service } from "./key-store/key-store";
import type { Tool, ToolContext } from "./tool";

/** One value a connector needs from the user. The Connectors page asks for it. */
export interface ConnectorField {
  readonly label: string;
  /** A secret is never shown again once saved. A setting is. A switch is "yes" when it's on. */
  readonly kind: "secret" | "setting" | "switch";
  readonly required: boolean;
  /** Where to find it, or what it does. */
  readonly help: string;
  /** Server setup then takes it as a file, too. */
  readonly isFile?: true;
}

export type ConnectorFields = Readonly<Record<string, ConnectorField>>;

/** Required fields are strings. The others may be undefined. */
export type FieldValues<Fields extends ConnectorFields> = {
  readonly [Key in keyof Fields]: Fields[Key]["required"] extends true
    ? string
    : string | undefined;
};

/**
 * Where a connector's tools run. `home-box` is for services on the home
 * network: see HomeBoxConnector. Tools that run inside the CLI aren't
 * connectors: see packages/catalog/machine.ts.
 */
export type RunsOn = "hosted" | "home-box";

/** What the hosted app remembers while the user is on the service's page. */
export interface PendingSignIn {
  /** Must come back unchanged, or the answer isn't to our question. */
  readonly state: string;
  /** PKCE: proves that whoever asked is the one who gets the answer. */
  readonly verifier: string;
  readonly redirectUri: string;
}

/**
 * For services the user connects on the service's own page, with OAuth. The
 * hosted app keeps `PendingSignIn` and checks the state.
 */
export interface BrowserSignIn {
  /** The field to save the result in. The form leaves it out. */
  readonly field: string;
  /** The page to send the browser to. */
  start(context: ToolContext, pending: PendingSignIn): Promise<string>;
  /** Swaps the code the service sent back for the value to save. */
  finish(
    context: ToolContext,
    code: string,
    pending: PendingSignIn,
  ): Promise<string>;
  /** Ends the sign-in at the service. */
  end(context: ToolContext): Promise<void>;
}

export interface Connector {
  readonly service: Service;
  readonly label: string;
  readonly runsOn: RunsOn;
  /** What the user types in. With a `connection`, only optional settings. */
  readonly fields: ConnectorFields;
  /** Set when the Connect button does the rest. */
  readonly connection?: Connection;
  readonly tools: readonly Tool[];
  readonly signIn?: BrowserSignIn;
  /**
   * Asks the service whether the saved values work, and says who they belong
   * to. Throws a ToolError when they don't.
   */
  status(context: ToolContext): Promise<Record<string, string | null>>;
}

/** Its calls go through the home box. List it in packages/catalog/home-box.ts. */
export interface HomeBoxConnector extends Connector {
  readonly runsOn: "home-box";
}

/** Throws a `missing_key` ToolError when a required field isn't saved. */
export async function readFields<const Fields extends ConnectorFields>(
  service: Service,
  fields: Fields,
  { userId, keys }: ToolContext,
): Promise<FieldValues<Fields>> {
  const saved = await keys.read(userId, service);
  const values = Object.entries(fields).map(([key, { label, required }]) => {
    if (required && !saved[key]) {
      throw new ToolError(
        "missing_key",
        `No ${service} ${label} yet. Add it on the Connectors page.`,
      );
    }
    return [key, saved[key]];
  });
  return Object.fromEntries(values);
}
