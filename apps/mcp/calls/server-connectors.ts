import { connectors } from "@agent-tools/catalog";
import type { Connector } from "@agent-tools/internal";
import { hasServerApp } from "../connect/saved";

/** The connectors that can do without their Connect button, as they are without it. */
const byHand = new Map(
  connectors.flatMap(({ connection, ...connector }) => {
    if (!connection?.byHand) return [];
    const fields = { ...connection.byHand, ...connector.fields };
    return [[connector.service, { ...connector, fields }] as const];
  }),
);

/**
 * Every connector, as this server has it. While a service's app isn't set, one
 * that can be connected by hand has no Connect button and asks for its keys.
 * Each is always the same object, so that two lists can be compared.
 */
export const serverConnectors = (): readonly Connector[] =>
  connectors.map((connector) =>
    hasServerApp(connector)
      ? connector
      : (byHand.get(connector.service) ?? connector),
  );
