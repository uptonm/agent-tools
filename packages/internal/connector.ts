import type { Part, Setting } from "./access";
import type { ApiConnector } from "./api";
import type { Connection, SignInSteps, Values } from "./connection";
import type { Device } from "./device";
import { ToolError } from "./errors";
import type { HomeApiFilter, HomeApiRequest } from "./home-api";
import type { Service } from "./key-store/key-store";
import type { DeviceSearch, Recognise } from "./recognise";
import type { Tool, ToolContext } from "./tool";

/** One value a connector needs from the user. The Connectors page asks for it. */
export interface ConnectorField {
  readonly label: string;
  /** A secret is never shown again once saved. A setting is. A switch is "yes" when it's on. */
  readonly kind: "secret" | "setting" | "switch";
  readonly required: boolean;
  /** Where to find it, or what it does. */
  readonly help: string;
  /**
   * It says where this connector's keys and passwords go. A new address never
   * gets the ones from the old: the user enters them again, or signs in again.
   */
  readonly isAddress?: true;
  /** A setting for a hosted connector's local reads. It is independent of the hosted sign-in. */
  readonly forHomeConnection?: true;
}

export type ConnectorFields = Readonly<Record<string, ConnectorField>>;

/** Where the user gets what they enter. Its page then leads there, one step at a time. */
export interface KeyPage {
  /** Where it's made: a path on the service at home, or the whole address of a page on the web. */
  readonly open: string;
  /** What to do there, in two or three short lines. */
  readonly steps: readonly string[];
  /** Where else it may be, for versions without that page. */
  readonly elsewhere?: string;
  /** The names of the fields that come back from there. Those that are neither these nor the address can wait. */
  readonly bringsBack: readonly string[];
  /**
   * A service that may take the same key, when it runs on the same device. The
   * page then offers the key saved for that one, and tries it only after a
   * press. Both have to give these fields the same names.
   */
  readonly sameAs?: Service;
}

/** The names of the fields that say where keys and passwords go. */
export const addressFields = (fields: ConnectorFields): string[] =>
  Object.entries(fields)
    .filter(([, field]) => field.isAddress && !field.forHomeConnection)
    .map(([name]) => name);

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

/** Short plain sentences about the tools, up to about 45 letters each. */
export interface Abilities {
  /** What the tools that only read are for. */
  readonly look: readonly string[];
  /** What the others are for. Empty when there are none. */
  readonly change: readonly string[];
}

/** A permission verified against the service's grant, independently of agent access. */
export interface ConnectorGrant {
  readonly label: string;
  readonly level?: "read" | "read and write";
  readonly granted: boolean;
  /** Tools that are blocked if this grant is missing, or use it if granted. */
  readonly tools: readonly string[];
  readonly purpose?: string;
}

export interface OAuthRepair {
  readonly scopes: readonly string[];
  readonly existingScopes: readonly string[];
}

export interface ConnectorInspection {
  readonly facts: Record<string, string | null>;
  readonly grants: readonly ConnectorGrant[];
  /** Permission names from a provider's advisory scope check. */
  readonly permissionHints?: readonly Pick<ConnectorGrant, "label" | "level">[];
  readonly approvalPage?: string;
  /** The provider's pending approval, when it authorizes all changes together. */
  readonly approvalGrants?: readonly { label: string; level: string }[];
  readonly canApproveAll?: boolean;
  readonly oauthRepair?: OAuthRepair;
}

export interface Connector {
  readonly service: Service;
  readonly label: string;
  /** What it's for, in a few plain words. Agents with many tools find them by it. */
  readonly about: string;
  /** The same for a person, next to its name. Up to about 32 letters fit on one line. */
  readonly cardText: string;
  /** What kind of thing it is, for finding it among all the others. */
  readonly group: "work" | "infrastructure" | "home";
  /** What agents can do with it, for a person who thinks about connecting it. */
  readonly abilities: Abilities;
  /** The most private of what its reads show, such as "who's at home". Said where they're set. */
  readonly readsShow?: string;
  /** What the owner needs to know when setting this connector's permissions. */
  readonly permissionNote?: string;
  readonly runsOn: RunsOn;
  /**
   * What Writes are set to in the preset Standard. Reads are on Allow, unless
   * this is off. Where two columns for all tools make no sense, the parts that
   * get their own. A tool that's in none of them is off.
   */
  readonly access: Setting | readonly [Part, ...Part[]];
  /** The names of tools that are custom in a preset, on Ask, when it has Writes on Allow. */
  readonly startOnAsk?: readonly string[];
  /** What the user types in. With a `connection`, only settings. */
  readonly fields: ConnectorFields;
  /** Only without a `connection`. */
  readonly keyPage?: KeyPage;
  /** Set when the Connect button does the rest. */
  readonly connection?: Connection;
  readonly tools: readonly Tool[];
  readonly api?: () => Promise<{ readonly api: ApiConnector }>;
  /**
   * Asks the service whether the saved values work, and says who they belong
   * to. Throws a ToolError when they don't. The first value is in
   * the list of connectors, so the most telling one goes there.
   */
  status(context: ToolContext): Promise<Record<string, string | null>>;
  /** Owner-page check for a service that can verify individual permissions. */
  inspect?(
    context: ToolContext,
    enabledApiTools: ReadonlySet<string>,
  ): Promise<ConnectorInspection>;
}

/**
 * What `agent-tools serve` runs of a connector for the home network, in the
 * connector's serve.ts, discovered through its registration. All of it is built
 * into the CLI, so a change here needs a new release.
 */
/** How `serve` sends one finished API request to a local connector. */
export interface ServedApi {
  device(
    saved: Values,
    request: HomeApiRequest,
    signal: AbortSignal,
  ): Device | Promise<Device>;
  readonly isAt: Recognise;
  /** The path on the device, from the description's path. */
  pathOf(path: string): string;
  headers?(
    saved: Values,
    device: Device,
    signal: AbortSignal,
  ): Record<string, string> | Promise<Record<string, string>>;
  readonly filter?: HomeApiFilter;
  /** True when this call would cut off the machine at home. */
  own?(
    request: HomeApiRequest,
    saved: Values,
    ownAddresses: readonly string[],
  ): Promise<boolean>;
}

export interface ServedConnector
  extends Pick<Connector, "service" | "tools" | "status"> {
  /** Lets the user find the service instead of typing in its address. */
  readonly find?: DeviceSearch;
  /** The part of its `connection` that runs at home. */
  readonly signIn?: SignInSteps;
  /** Present when this connector can send a finished API request at home. */
  readonly homeApi?: ServedApi;
}

/**
 * Its calls go through the home box. Register it with runsOn: "home-box".
 * What the site shows or decides is only here, and never in the CLI.
 */
export interface HomeBoxConnector extends Connector, ServedConnector {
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
