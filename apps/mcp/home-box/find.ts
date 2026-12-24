import { homeBoxConnectors } from "@agent-tools/catalog/home-box";
import { type Connector, type Found, foundSchema } from "@agent-tools/internal";
import { runOnHomeBox } from "./call";

/** Whether the home box can look for this service on its network. */
export const canFind = ({ service }: Connector) =>
  homeBoxConnectors.some((each) => each.service === service && each.find);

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
