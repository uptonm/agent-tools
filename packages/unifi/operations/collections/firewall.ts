import { textOf } from "../../record";
import { byIdOrName, byNumber, byText, type Collection } from "./collection";

export const portForwards: Collection = {
  path: "rest/portforward",
  one: "port forward",
  key: "portForwards",
  row: (rule) => ({
    name: textOf(rule, "name"),
    enabled: rule.enabled ?? null,
    protocol: rule.proto ?? null,
    wan: rule.pfwd_interface ?? null,
    port: rule.dst_port ?? null,
    forwardTo: rule.fwd
      ? `${rule.fwd}:${rule.fwd_port ?? rule.dst_port ?? ""}`
      : null,
    destination: rule.destination_ip ?? null,
  }),
  matches: byIdOrName,
};

export const firewallRules: Collection = {
  path: "rest/firewallrule",
  one: "firewall rule",
  key: "firewallRules",
  row: (rule) => ({
    id: rule._id ?? null,
    name: textOf(rule, "name"),
    enabled: rule.enabled ?? null,
    action: rule.action ?? null,
    ruleset: rule.ruleset ?? null,
    index: rule.rule_index ?? null,
    protocol: rule.protocol ?? null,
    source: rule.src_address ?? null,
    destination: rule.dst_address ?? null,
    destinationPort: rule.dst_port ?? null,
  }),
  order: (a, b) => byText("ruleset")(a, b) || byNumber("index")(a, b),
  matches: byIdOrName,
};

export const firewallGroups: Collection = {
  path: "rest/firewallgroup",
  one: "firewall group",
  key: "firewallGroups",
  row: (group) => ({
    name: textOf(group, "name"),
    type: group.group_type ?? null,
    members: group.group_members ?? [],
  }),
  order: (a, b) => byText("type")(a, b) || byText("name")(a, b),
  matches: byIdOrName,
};
