import {
  firewallGroups,
  firewallRules,
  portForwards,
} from "../operations/collections/firewall";
import { getTool, listTool } from "./collection-tools";

export const firewallTools = [
  listTool(portForwards, {
    name: "unifi_list_port_forwards",
    description: "List UniFi port forwards from the internet.",
  }),
  getTool(portForwards, {
    name: "unifi_get_port_forward",
    description: "Get every setting of one UniFi port forward.",
  }),
  listTool(firewallRules, {
    name: "unifi_list_firewall_rules",
    description: "List UniFi firewall rules in the order they apply.",
  }),
  getTool(firewallRules, {
    name: "unifi_get_firewall_rule",
    description: "Get every setting of one UniFi firewall rule.",
  }),
  listTool(firewallGroups, {
    name: "unifi_list_firewall_groups",
    description:
      "List UniFi's groups of addresses and ports that firewall rules use.",
  }),
  getTool(firewallGroups, {
    name: "unifi_get_firewall_group",
    description: "Get every setting of one UniFi firewall group.",
  }),
];
