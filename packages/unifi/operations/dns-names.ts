import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";
import type { UnifiContext } from "../context";
import { lines, type Plan, refuse } from "./plan";

/** Names that only work at home, because the gateway answers for them. */

const PATH = "dns/policies";
const TTL_SECONDS = 14_400;

/** Home Connection finds Cloudflare by these. */
const TUNNEL_NAMES = "argotunnel.com";

const nameSchema = z.looseObject({
  id: z.string(),
  type: z.string(),
  enabled: z.boolean(),
  domain: z.string().nullish(),
});
type DnsName = z.output<typeof nameSchema>;

/** Where each type keeps what the name leads to. */
const VALUES = [
  "ipv4Address",
  "ipv6Address",
  "targetDomain",
  "ipAddress",
  "mailServerDomain",
  "serverDomain",
  "text",
];

const show = (name: DnsName) => {
  const field = VALUES.find((each) => typeof name[each] === "string");
  return {
    id: name.id,
    name: name.domain ?? "",
    type: name.type.replace(/_RECORD$/, ""),
    leadsTo: field ? String(name[field]) : null,
    enabled: name.enabled,
  };
};

const describe = ({ name, type, leadsTo, enabled }: ReturnType<typeof show>) =>
  `${type} ${name} → ${leadsTo ?? "unknown"}${enabled ? "" : ", off"}`;

export const listDnsNames = async (client: UnifiClient) => ({
  names: (await client.official.list(PATH, nameSchema)).map(show),
});

const plainName = (name: string) => name.toLowerCase().replace(/\.$/, "");

const isAtOrUnder = (name: string, parent: string) =>
  name === parent || name.endsWith(`.${parent}`);

/** Refuses a name that Agent Tools looks up from home. */
async function guardOwnNames(
  { ownHosts }: UnifiContext,
  { name, type }: { name: string; type: string },
): Promise<void> {
  const hosts = await ownHosts();
  const plain = plainName(name).replace(/^\*\./, "");
  const isPattern = type === "FORWARD_DOMAIN" || name.startsWith("*.");
  const needed = hosts.find(
    (host) => plain === host || (isPattern && isAtOrUnder(host, plain)),
  );
  if (!needed && !isAtOrUnder(plain, TUNNEL_NAMES)) return;
  throw refuse(
    `Agent Tools itself needs ${needed ?? "that name"}, and this would change where it leads at home. If you mean to, do it in UniFi.`,
  );
}

export async function planDnsName(
  context: UnifiContext,
  input: { name: string; leadsTo: string },
): Promise<Plan> {
  const name = plainName(input.name);
  const leadsTo = plainName(input.leadsTo);
  const [type, field] = z.ipv4().safeParse(leadsTo).success
    ? ["A", "ipv4Address"]
    : z.ipv6().safeParse(leadsTo).success
      ? ["AAAA", "ipv6Address"]
      : ["CNAME", "targetDomain"];
  await guardOwnNames(context, { name, type });
  const { names } = await listDnsNames(context.client);
  const clash = names.find(
    (each) =>
      plainName(each.name) === name &&
      (each.type === type || each.type === "CNAME" || type === "CNAME"),
  );
  if (clash) {
    throw refuse(
      `That name leads somewhere already: ${describe(clash)}. Delete that one first.`,
    );
  }
  return {
    description: lines(
      `Would create: ${type} ${name} → ${leadsTo}`,
      "At home it then leads there, whatever the internet says about the name.",
    ),
    async apply() {
      const created = await context.client.official.post(
        PATH,
        {
          type: `${type}_RECORD`,
          enabled: true,
          domain: name,
          [field]: leadsTo,
          ttlSeconds: TTL_SECONDS,
        },
        nameSchema,
      );
      return { created: show(created) };
    },
  };
}

export async function planDnsNameDeletion(
  context: UnifiContext,
  id: string,
): Promise<Plan> {
  const { client } = context;
  const { names } = await listDnsNames(client);
  const found = names.find((each) => each.id === id);
  if (!found) {
    throw new ToolError("not_found", `UniFi has no name with the ID ${id}.`);
  }
  await guardOwnNames(context, found);
  return {
    description: `Would delete: ${describe(found)}`,
    async apply() {
      await client.official.delete(`${PATH}/${pathPart(id)}`);
      return { deleted: found };
    },
  };
}
