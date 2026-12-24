import type { Part } from "@agent-tools/internal";
import { clientTools } from "./tools/clients";
import { controllerTools } from "./tools/controller";
import { deviceTools } from "./tools/devices";
import { dpiTools, trafficTools } from "./tools/dpi";
import { firewallTools } from "./tools/firewall";
import { firewallChangeTools } from "./tools/firewall-changes";
import { networkTools, reservationTools } from "./tools/networks";
import { profileTools } from "./tools/profiles";
import { settingsTools } from "./tools/settings";
import { voucherTools } from "./tools/vouchers";

export const parts: readonly [Part, ...Part[]] = [
  {
    id: "unifi/network",
    label: "Network",
    startsWith: "ask",
    tools: [
      ...controllerTools,
      ...deviceTools,
      ...networkTools,
      ...firewallTools,
      ...profileTools,
      ...dpiTools,
      ...firewallChangeTools,
      ...settingsTools,
    ],
  },
  {
    // Who is home and what they do there, and codes for the guest Wi-Fi.
    id: "unifi/clients",
    label: "Clients and guests",
    startsWith: "off",
    tools: [
      ...clientTools,
      ...reservationTools,
      ...voucherTools,
      ...trafficTools,
    ],
  },
];
