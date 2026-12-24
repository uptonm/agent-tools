import type { HomeBoxConnector } from "@agent-tools/internal";
import { isSurelyNetwork } from "./client";
import { connect, fields } from "./connect";
import { checkStatus } from "./operations/controller";
import { clientTools } from "./tools/clients";
import { controllerTools } from "./tools/controller";
import { deviceTools } from "./tools/devices";
import { dpiTools } from "./tools/dpi";
import { firewallTools } from "./tools/firewall";
import { networkTools } from "./tools/networks";
import { profileTools } from "./tools/profiles";
import { voucherTools } from "./tools/vouchers";

export const unifi: HomeBoxConnector = {
  service: "unifi",
  label: "UniFi",
  about: "the home network: Wi-Fi, connected devices and firewall",
  runsOn: "home-box",
  fields,
  find: { addressOn: (host) => `https://${host}`, isAt: isSurelyNetwork },
  tools: [
    ...controllerTools,
    ...deviceTools,
    ...clientTools,
    ...voucherTools,
    ...networkTools,
    ...firewallTools,
    ...profileTools,
    ...dpiTools,
  ],
  status: async (context) => checkStatus(await connect(context)),
};
