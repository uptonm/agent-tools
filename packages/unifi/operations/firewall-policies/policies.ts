import { z } from "zod";
import type { UnifiClient } from "../../client";
import { textOf } from "../../record";
import { networks as networkList } from "../collections/network";
import { isSameText } from "../find-one";

/** Rules between the zones of the firewall, which replaced the older rules by direction. */

export const POLICIES = "firewall/policies";

const text = z.string();
const isOpposite = z.boolean().nullish();

const portsSchema = z.looseObject({
  matchOpposite: isOpposite,
  items: z
    .array(
      z.looseObject({
        value: z.number().nullish(),
        start: z.number().nullish(),
        stop: z.number().nullish(),
      }),
    )
    .nullish(),
});

const addressSchema = z.looseObject({
  value: text.nullish(),
  start: text.nullish(),
  stop: text.nullish(),
});

const filterSchema = z.looseObject({
  type: text,
  ipAddressFilter: z
    .looseObject({
      matchOpposite: isOpposite,
      items: z.array(addressSchema).nullish(),
    })
    .nullish(),
  networkFilter: z
    .looseObject({ matchOpposite: isOpposite, networkIds: z.array(text) })
    .nullish(),
  // One address next to another filter, and a list on its own.
  macAddressFilter: z
    .union([text, z.looseObject({ macAddresses: z.array(text) })])
    .nullish(),
  portFilter: portsSchema.nullish(),
});
export type Filter = z.output<typeof filterSchema>;

const sideSchema = z.looseObject({
  zoneId: text,
  trafficFilter: filterSchema.nullish(),
});
/** Where the traffic comes from, or where it goes. */
export type Side = z.output<typeof sideSchema>;

const nameOrNumber = z.union([text, z.number()]).nullish();

export const policySchema = z.looseObject({
  // Rules from before the zones have none, and this API can't change those.
  id: text.nullish(),
  name: text,
  enabled: z.boolean(),
  index: z.number().nullish(),
  action: z.looseObject({ type: text }),
  source: sideSchema,
  destination: sideSchema,
  connectionStateFilter: z.array(text).nullish(),
  ipProtocolScope: z
    .looseObject({
      protocolFilter: z
        .looseObject({
          protocol: z.looseObject({ name: nameOrNumber }).nullish(),
          preset: z.looseObject({ name: nameOrNumber }).nullish(),
          protocolNumber: nameOrNumber,
          matchOpposite: isOpposite,
        })
        .nullish(),
    })
    .nullish(),
  metadata: z.looseObject({ origin: text.nullish() }).nullish(),
});
export type Policy = z.output<typeof policySchema>;

const zoneSchema = z.object({
  id: text,
  name: text,
  networkIds: z.array(text),
});
export type Zone = z.output<typeof zoneSchema>;

const networkSchema = z.object({
  id: text,
  name: text,
  vlanId: z.number().nullish(),
});

/** The addresses of a network, which only the Network app's own API lists together. */
export interface Network extends z.output<typeof networkSchema> {
  subnet: string;
}

/** What a policy refers to by ID. */
export interface Site {
  zones: readonly Zone[];
  networks: readonly Network[];
}

export async function readSite(client: UnifiClient): Promise<Site> {
  const [zones, networks, details] = await Promise.all([
    client.official.list("firewall/zones", zoneSchema),
    client.official.list("networks", networkSchema),
    client.list(networkList.path),
  ]);
  return {
    zones,
    networks: networks.map((network) => {
      const same = details.find((each) =>
        isSameText(textOf(each, "name"), network.name),
      );
      return { ...network, subnet: textOf(same ?? {}, "ip_subnet") };
    }),
  };
}

export const readPolicies = (client: UnifiClient) =>
  client.official.list(POLICIES, policySchema);

/** Whether somebody made it, and it isn't one that UniFi needs or derives itself. */
export const isOwnersOwn = ({ metadata }: Policy) =>
  (metadata?.origin ?? "USER_DEFINED") === "USER_DEFINED";

export const isBlocking = ({ action }: Pick<Policy, "action">) =>
  action.type !== "ALLOW";
