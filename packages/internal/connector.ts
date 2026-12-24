import { ToolError } from "./errors";
import type { Service } from "./key-store/key-store";
import type { Tool, ToolContext } from "./tool";

/** One value a connector needs from the user. The Connectors page asks for it. */
export interface ConnectorField {
  readonly label: string;
  /** A secret is never shown again once saved. A setting is. */
  readonly kind: "secret" | "setting";
  readonly required: boolean;
  /** Where to find it, or what it does. */
  readonly help: string;
}

export type ConnectorFields = Readonly<Record<string, ConnectorField>>;

/** Required fields are strings. The others may be undefined. */
export type FieldValues<Fields extends ConnectorFields> = {
  readonly [Key in keyof Fields]: Fields[Key]["required"] extends true
    ? string
    : string | undefined;
};

/**
 * Where a connector's tools run. Only `hosted` works so far. `home-box` is for
 * services on the home network, and `machine` for tools that run inside the
 * CLI on the machine that calls them, with no key from the hosted app.
 */
export type RunsOn = "hosted" | "home-box" | "machine";

export interface Connector {
  readonly service: Service;
  readonly label: string;
  readonly runsOn: RunsOn;
  readonly fields: ConnectorFields;
  readonly tools: readonly Tool[];
  /**
   * Asks the service whether the saved values work, and says who they belong
   * to. Throws a ToolError when they don't.
   */
  status(context: ToolContext): Promise<Record<string, string | null>>;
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
