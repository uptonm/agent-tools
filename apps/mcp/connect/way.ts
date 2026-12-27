import type { Connector, OAuthRepair } from "@agent-tools/internal";
import type { OneRequest } from "../db/suggestions";

export type Repair = OAuthRepair & { connectedAt: number };

/** What the Connectors page then says. */
export interface Disconnected {
  text: string;
  /** Where to go on, at the service. */
  link?: string;
  /** What the owner has nothing left to decide about, for `withdrawEmpty`. */
  empty?: readonly OneRequest[];
}

/** One way to connect a service. All three throw a ToolError that says what went wrong. */
export interface Way {
  /** Returns the service's page to go to, or null when that wasn't needed and it's connected. */
  start(
    userId: string,
    connector: Connector,
    repair?: Repair,
  ): Promise<string | null>;
  /**
   * Checks what the service sent the browser back with, and saves the connection.
   * Returns the service's page to go on to, if it wants the browser back.
   */
  finish(
    userId: string,
    connector: Connector,
    sent: URLSearchParams,
  ): Promise<string | undefined>;
  disconnect(userId: string, connector: Connector): Promise<Disconnected>;
}
