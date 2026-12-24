import type { Tool } from "@agent-tools/internal";
import { clientTools } from "./clients";
import { controllerTools } from "./controller";
import { deviceTools } from "./devices";
import { dpiTools, trafficTools } from "./dpi";
import { firewallTools } from "./firewall";
import { firewallChangeTools } from "./firewall-changes";
import { networkTools, reservationTools } from "./networks";
import { profileTools } from "./profiles";
import { settingsTools } from "./settings";
import { voucherTools } from "./vouchers";

export const tools: readonly Tool[] = [
  ...controllerTools,
  ...deviceTools,
  ...networkTools,
  ...firewallTools,
  ...firewallChangeTools,
  ...profileTools,
  ...settingsTools,
  ...dpiTools,
  ...clientTools,
  ...reservationTools,
  ...voucherTools,
  ...trafficTools,
];
