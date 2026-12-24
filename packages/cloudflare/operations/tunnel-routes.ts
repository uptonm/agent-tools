import {
  ALREADY,
  HOME_BOX_PORT,
  lines,
  type Plan,
  pathPart,
  refuse,
} from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareContext } from "../connect";
import { readApplications } from "./access";
import { plainName } from "./names";
import {
  covers,
  guardOwnTunnel,
  locksOn,
  ownHostsOf,
  traceRecords,
  tunnelHostOf,
} from "./own";
import { refuseOwn } from "./refuse-own";
import { findTunnel, tunnelsPath } from "./tunnels";
import { zoneAround } from "./zones";

/** Where a tunnel leads: each address, and the service behind it. */

/** Everything in it, because Cloudflare only takes a tunnel's settings as a whole. */
const routeSchema = z.looseObject({
  hostname: z.string().nullish(),
  /** A regular expression. */
  path: z.string().nullish(),
  service: z.string(),
  originRequest: z.looseObject({}).nullish(),
});
type Route = z.output<typeof routeSchema>;

const settingsSchema = z
  .object({
    config: z
      .looseObject({ ingress: z.array(routeSchema).nullish() })
      .nullish(),
  })
  .nullish();

/** What a tunnel answers when no route fits. Cloudflare wants one of these at the end. */
const NOWHERE = { service: "http_status:404" };

/** Every way to write the machine that the tunnel is on. */
const SELF =
  /^((.+\.)?localhost\.?|127\.[\d.]+|0(\.0){0,3}|\[(::1?|(0+:)+0*[01]|::ffff:(127\.|7f)[\da-f:.]+)\])$/i;

/** `agent-tools serve` listens there, and only our own address may lead to it. */
function guardOwnService(service: string): void {
  const url = URL.parse(service);
  if (url && SELF.test(url.hostname) && Number(url.port) === HOME_BOX_PORT) {
    throw refuseOwn(
      "Home Connection",
      "this would be a second way in to it, without its lock",
    );
  }
}

const ignoresCertificate = ({ originRequest }: Route) =>
  originRequest?.noTLSVerify === true;

const addressOf = ({ hostname, path }: Route) =>
  `${hostname || "every other address"}${path ? ` (paths like ${path})` : ""}`;

const describe = (route: Route) =>
  `${addressOf(route)} → ${route.service}${ignoresCertificate(route) ? ", whatever certificate that has" : ""}`;

const show = (route: Route) => ({
  hostname: route.hostname || null,
  path: route.path || null,
  service: route.service,
  ignoresCertificate: ignoresCertificate(route),
});

async function openTunnel(context: CloudflareContext, ref: string) {
  const { client } = context;
  const account = await context.account();
  const tunnel = await findTunnel(client, account, ref);
  if (tunnel.config_src === "local") {
    throw refuse(
      `The routes of ${tunnel.name} are in a file next to its cloudflared, so they can only be changed there.`,
    );
  }
  const path = `${tunnelsPath(account)}/${pathPart(tunnel.id)}/configurations`;
  const { config } = (await client.get(path, settingsSchema)) ?? {};
  const routes = config?.ingress ?? [];
  await guardOwnTunnel(context, tunnel, routes);
  return {
    ...{ account, tunnel, routes },
    async save(changed: Route[]) {
      const last = changed.at(-1);
      await client.needing("argotunnel.write").change(
        "PUT",
        path,
        {
          config: {
            ...config,
            ingress: last && !last.hostname ? changed : [...changed, NOWHERE],
          },
        },
        z.unknown(),
      );
    },
  };
}

export interface RouteValues {
  address: string;
  path?: string | undefined;
  service: string;
  ignoresCertificate?: boolean | undefined;
}

const isAt =
  (address: string, path: string | undefined) =>
  ({ hostname, path: itsPath }: Route) =>
    plainName(hostname ?? "") === address && (itsPath || undefined) === path;

/** What still stands between the route and somebody who could use it. */
async function describeWay(
  context: CloudflareContext,
  { account, tunnel }: Awaited<ReturnType<typeof openTunnel>>,
  address: string,
): Promise<string> {
  const target = tunnelHostOf(tunnel.id);
  const [records, applications] = await Promise.all([
    traceRecords(context, [address]),
    readApplications(context.client, account),
  ]);
  const leads = records.get(address)?.some(({ content }) => content === target);
  const locks = locksOn(address.replace("*", "x"), applications);
  return lines(
    leads
      ? undefined
      : `No DNS record leads here yet. It takes a proxied CNAME from ${address} to ${target}.`,
    locks.length > 0
      ? `Access guards it: ${locks.map(({ name }) => name).join(", ")}.`
      : "No Access application guards it, so anybody who knows the address can open it.",
  );
}

export async function planRoute(
  context: CloudflareContext,
  ref: string,
  { address, path, service, ignoresCertificate: ignores }: RouteValues,
): Promise<Plan> {
  guardOwnService(service);
  const host = plainName(address);
  const own = (await ownHostsOf(context)).find((each) => each === host);
  if (own) throw refuseOwn(own, "another tunnel leads there");
  await zoneAround(context.client, host);
  const opened = await openTunnel(context, ref);
  const { tunnel, routes, save } = opened;
  if (routes.some(isAt(host, path))) {
    throw refuse(
      `${tunnel.name} has a route for that already. Change that one with cloudflare_change_tunnel_route.`,
    );
  }
  const route: Route = {
    hostname: host,
    ...(path && { path }),
    service,
    ...(ignores && { originRequest: { noTLSVerify: true } }),
  };
  // Cloudflare takes the first one that fits, so it goes before whatever would take its visitors.
  const next = routes.findIndex(
    (each) =>
      (!each.hostname || covers(each.hostname, host)) && (path || !each.path),
  );
  const at = next < 0 ? routes.length : next;
  return {
    description: lines(
      `Would add to ${tunnel.name}: ${describe(route)}`,
      await describeWay(context, opened, host),
    ),
    async apply() {
      await save([...routes.slice(0, at), route, ...routes.slice(at)]);
      return { tunnel: tunnel.name, added: show(route) };
    },
  };
}

async function findRoute(
  context: CloudflareContext,
  ref: string,
  { address, path }: Pick<RouteValues, "address" | "path">,
) {
  const opened = await openTunnel(context, ref);
  const host = plainName(address);
  const route = opened.routes.find(isAt(host, path));
  if (!route) {
    throw refuse(
      `${opened.tunnel.name} has no route for ${host}${path ? ` with the path ${path}` : ""}. cloudflare_get_tunnel has them.`,
    );
  }
  return { opened, route, host };
}

export async function planRouteChange(
  context: CloudflareContext,
  ref: string,
  {
    address,
    path,
    service,
    ignoresCertificate: ignores,
  }: Partial<RouteValues> & Pick<RouteValues, "address">,
): Promise<Plan> {
  if (service) guardOwnService(service);
  const { opened, route, host } = await findRoute(context, ref, {
    address,
    path,
  });
  const { tunnel, routes, save } = opened;
  const changed: Route = {
    ...route,
    ...(service && { service }),
    ...(ignores !== undefined && {
      originRequest: { ...route.originRequest, noTLSVerify: ignores },
    }),
  };
  const [before, after] = [describe(route), describe(changed)];
  if (before === after) throw refuse(ALREADY);
  return {
    description: lines(
      `Now: ${before}`,
      `Then: ${after}`,
      await describeWay(context, opened, host),
    ),
    async apply() {
      await save(routes.map((each) => (each === route ? changed : each)));
      return {
        tunnel: tunnel.name,
        before: show(route),
        after: show(changed),
      };
    },
  };
}

export async function planRouteRemoval(
  context: CloudflareContext,
  ref: string,
  at: Pick<RouteValues, "address" | "path">,
): Promise<Plan> {
  const { opened, route, host } = await findRoute(context, ref, at);
  const { tunnel, routes, save } = opened;
  return {
    description: lines(
      `Would remove from ${tunnel.name}: ${describe(route)}`,
      `Nobody can open ${host} through it anymore. Its DNS record and its Access application stay.`,
    ),
    async apply() {
      await save(routes.filter((each) => each !== route));
      return { tunnel: tunnel.name, removed: show(route) };
    },
  };
}
