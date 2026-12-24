import type { Tool } from "@agent-tools/internal";
import { z } from "zod";
import { ACTIONS, PROTOCOLS } from "../operations/firewall-policies/build";
import {
  getPolicy,
  listPolicies,
  planPolicy,
  planPolicyDeletion,
  planPolicySwitch,
} from "../operations/firewall-policies/change";
import {
  PROTOCOLS as FORWARDED,
  planPortForward,
  planPortForwardDeletion,
  planPortForwardUpdate,
} from "../operations/port-forwards";
import { defineUnifiChange, defineUnifiTool } from "../unifi-tool";
import { ipv4, isPortRange, list, newName, onOff, text } from "./inputs";

const policyRef = text().describe(
  "The policy's exact name or ID, from unifi_list_firewall_policies.",
);

const zone = (side: string) =>
  text().describe(
    `The zone that the traffic ${side}, such as Internal or External. unifi_list_firewall_policies has them.`,
  );

const who = (side: string) =>
  list()
    .optional()
    .describe(
      `Only traffic ${side} these, separated by commas: names of networks in the zone, or IPv4 addresses and subnets. The whole zone when missing.`,
    );

const policyTools = [
  defineUnifiTool({
    name: "unifi_list_firewall_policies",
    description:
      "List UniFi firewall policies in the order they apply, with the zones and networks that they're about.",
    effect: "read",
    input: z.strictObject({}),
    run: (_input, client) => listPolicies(client),
  }),
  defineUnifiTool({
    name: "unifi_get_firewall_policy",
    description: "Get every setting of one UniFi firewall policy.",
    effect: "read",
    input: z.strictObject({ policy: policyRef }),
    run: ({ policy }, client) => getPolicy(client, policy),
  }),
  defineUnifiChange({
    name: "unifi_create_firewall_policy",
    description:
      "Add a UniFi firewall policy that allows or stops traffic between two zones. One that stops traffic only stops new connections. Needs confirm: true.",
    effect: "destructive",
    careful: "Changes who gets in",
    input: z.strictObject({
      name: newName,
      action: z
        .enum(ACTIONS)
        .describe("block drops the traffic silently, and reject says no."),
      fromZone: zone("comes from"),
      toZone: zone("goes to"),
      from: who("from"),
      to: who("to"),
      ports: list()
        .refine(
          (ports) => ports.every(isPortRange),
          "Such as 443 or 80,8000-8010.",
        )
        .optional()
        .describe("Only traffic to these ports, such as 443 or 80,8000-8010."),
      protocol: z
        .enum(PROTOCOLS)
        .optional()
        .describe("any when missing, or tcp_udp when there are ports."),
    }),
    action: ({ name, action, fromZone, toZone }) =>
      `create the firewall policy ${name}: ${action} ${fromZone} to ${toZone}`,
    plan: (input, context) => planPolicy(context, input),
  }),
  defineUnifiChange({
    name: "unifi_switch_firewall_policy",
    description: "Turn a UniFi firewall policy on or off. Needs confirm: true.",
    effect: "destructive",
    careful: "Changes who gets in",
    input: z.strictObject({ policy: policyRef, state: onOff }),
    action: ({ policy, state }) =>
      `turn the firewall policy ${policy} ${state}`,
    plan: ({ policy, state }, context) =>
      planPolicySwitch(context, policy, state),
  }),
  defineUnifiChange({
    name: "unifi_delete_firewall_policy",
    description:
      "Delete a UniFi firewall policy. This can't be undone. Needs confirm: true.",
    effect: "destructive",
    careful: "Changes who gets in",
    input: z.strictObject({ policy: policyRef }),
    action: ({ policy }) => `delete the firewall policy ${policy}`,
    plan: ({ policy }, context) => planPolicyDeletion(context, policy),
  }),
];

const forwardRef = text().describe(
  "The port forward's exact name or ID, from unifi_list_port_forwards.",
);

const ports = () =>
  text().refine(
    (value) => value.split(",").every(isPortRange),
    "Such as 443, 8000-8010 or 80,443.",
  );

const forward = {
  name: newName,
  port: ports().describe(
    "The port from the internet, such as 443, 8000-8010 or 80,443.",
  ),
  to: ipv4.describe("The IPv4 address of the device at home."),
  toPort: ports()
    .optional()
    .describe("The port on that device. The same one when missing."),
  protocol: z.enum(FORWARDED),
};

const forwardTools = [
  defineUnifiChange({
    name: "unifi_create_port_forward",
    description:
      "Pass a port from the internet on to a device at home. Anyone on the internet can then reach it there. Needs confirm: true.",
    effect: "destructive",
    careful: "Opens your network",
    input: z.strictObject({
      ...forward,
      protocol: forward.protocol.default("tcp"),
    }),
    action: ({ name, port, to }) =>
      `open port ${port} from the internet to ${to}, as ${name}`,
    plan: (input, context) => planPortForward(context, input),
  }),
  defineUnifiChange({
    name: "unifi_update_port_forward",
    description:
      "Change a UniFi port forward, or turn it on or off. What's left out stays as it is. Needs confirm: true.",
    effect: "destructive",
    careful: "Opens your network",
    input: z.strictObject({
      forward: forwardRef,
      state: onOff.optional(),
      name: forward.name.optional(),
      port: forward.port.optional(),
      to: forward.to.optional(),
      toPort: forward.toPort,
      protocol: forward.protocol.optional(),
    }),
    action: ({ forward }) => `change the port forward ${forward}`,
    plan: ({ forward, ...changes }, context) =>
      planPortForwardUpdate(context, forward, changes),
  }),
  defineUnifiChange({
    name: "unifi_delete_port_forward",
    description:
      "Delete a UniFi port forward. This can't be undone. Needs confirm: true.",
    effect: "destructive",
    careful: "Can't be undone",
    input: z.strictObject({ forward: forwardRef }),
    action: ({ forward }) => `delete the port forward ${forward}`,
    plan: ({ forward }, context) => planPortForwardDeletion(context, forward),
  }),
];

export const firewallChangeTools: Tool[] = [...policyTools, ...forwardTools];
