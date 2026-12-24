import { z } from "zod";
import { defineCloudflareChange } from "../cloudflare-tool";
import {
  planRoute,
  planRouteChange,
  planRouteRemoval,
} from "../operations/tunnel-routes";
import { hostName, isOn, onOff, text } from "./inputs";

const tunnel = text().describe("The tunnel's exact name or its ID.");
const address = hostName().describe(
  "The address that visitors open, such as app.example.com. Starts with *. for a wildcard.",
);
const path = text()
  .max(200)
  .optional()
  .describe(
    "Only for a route that isn't for the whole address: its path, as cloudflare_get_tunnel shows it. Cloudflare reads it as a regular expression.",
  );
const service = z
  .string()
  .trim()
  .regex(
    /^((https?|tcp|ssh|rdp|smb):\/\/[\w.[\]:-]+|unix:\/[\w./-]+|http_status:[1-5]\d\d)$/,
    "Must be such as http://localhost:8080, ssh://localhost:22 or http_status:404.",
  )
  .describe(
    "What's behind it, as the machine with the tunnel reaches it: http://localhost:8080, https://10.0.0.5, ssh://localhost:22, or http_status:404 for nothing.",
  );
const ignoreCertificate = onOff
  .optional()
  .describe("on for an https:// service that made its own certificate.");

export const tunnelRouteTools = [
  defineCloudflareChange({
    name: "cloudflare_add_tunnel_route",
    description:
      "Let a Cloudflare Tunnel lead an address to a service at home. It also takes a DNS record, and an Access application if not everybody may open it. Without confirm: true, it says which of those are missing.",
    effect: "destructive",
    careful: "Opens your network",
    input: z.strictObject({
      tunnel,
      address,
      path,
      service,
      ignoreCertificate,
    }),
    action: ({ tunnel, address, service }) =>
      `let the tunnel ${tunnel} lead ${address} to ${service}`,
    plan: ({ tunnel, ignoreCertificate, ...route }, context) =>
      planRoute(context, tunnel, {
        ...route,
        ignoresCertificate: isOn(ignoreCertificate),
      }),
  }),
  defineCloudflareChange({
    name: "cloudflare_change_tunnel_route",
    description:
      "Change the service that a Cloudflare Tunnel leads an address to. Refuses the tunnel that Agent Tools itself needs. Without confirm: true, it shows the route as it is now and as it would be.",
    effect: "destructive",
    careful: "Changes a live address",
    input: z.strictObject({
      tunnel,
      address,
      path,
      service: service.optional(),
      ignoreCertificate,
    }),
    action: ({ tunnel, address }) =>
      `change where the tunnel ${tunnel} leads ${address}`,
    plan: ({ tunnel, ignoreCertificate, ...route }, context) =>
      planRouteChange(context, tunnel, {
        ...route,
        ignoresCertificate: isOn(ignoreCertificate),
      }),
  }),
  defineCloudflareChange({
    name: "cloudflare_remove_tunnel_route",
    description:
      "Take an address out of a Cloudflare Tunnel, so nobody can open it through there. Refuses the tunnel that Agent Tools itself needs. Needs confirm: true.",
    effect: "destructive",
    careful: "Takes an address offline",
    input: z.strictObject({ tunnel, address, path }),
    action: ({ tunnel, address }) =>
      `take ${address} out of the tunnel ${tunnel}`,
    plan: ({ tunnel, ...route }, context) =>
      planRouteRemoval(context, tunnel, route),
  }),
];
