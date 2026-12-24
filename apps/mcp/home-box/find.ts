import { homeBoxConnectors } from "@agent-tools/catalog/home-box";
import {
  type Connector,
  type Found,
  foundSchema,
  type Looked,
  lookedSchema,
} from "@agent-tools/internal";
import { runOnHomeBox } from "./call";

/** How the home box finds this service on its network. Undefined when it can't. */
export const searchFor = ({ service }: Connector) =>
  homeBoxConnectors.find((each) => each.service === service)?.find;

export const canFind = (connector: Connector) =>
  searchFor(connector) !== undefined;

/** Has the home box look for a service on its own network. Only call this when the user asks for it. */
export async function findOnHomeBox(
  userId: string,
  { service, label }: Connector,
): Promise<Found> {
  const output = await runOnHomeBox(
    userId,
    { kind: "find", service },
    { name: `the search for ${label}`, isRead: true },
  );
  return foundSchema.parse(output);
}

/** Has the home box see whether a service is at an address. Sends nothing secret there. */
export async function lookOnHomeBox(
  userId: string,
  { service, label }: Connector,
  address: string,
): Promise<Looked> {
  const output = await runOnHomeBox(
    userId,
    { kind: "look", service, address },
    { name: `the look for ${label}`, isRead: true },
  );
  return lookedSchema.parse(output);
}
