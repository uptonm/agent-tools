import { isIPv4 } from "node:net";
import { readFields, type ToolContext, ToolError } from "@agent-tools/internal";

export const usageAddress = {
  label: "usage socket address",
  kind: "setting",
  required: false,
  isAddress: true,
  forHomeConnection: true,
  help: "For Usage, enter the private IPv4 address and port of the usage socket on the T3 Code machine.",
} as const;

export async function readUsageAddress(context: ToolContext) {
  const saved = await readFields("t3-code", { usageAddress }, context);
  if (!saved.usageAddress) {
    throw new ToolError(
      "missing_key",
      "No T3 Code usage socket address yet. Add it on the Connectors page.",
    );
  }
  return parseUsageAddress(saved.usageAddress);
}

export function parseUsageAddress(address: string) {
  const [, host, portText] = /^([^:]+):(\d{1,5})$/.exec(address) ?? [];
  const port = Number(portText);
  const local = /^(?:10\.|127\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)/;
  if (!host || !isIPv4(host) || !local.test(host) || port < 1 || port > 65535) {
    throw new ToolError(
      "invalid_input",
      "Enter the private IPv4 address and port of the T3 Code usage socket on the Connectors page.",
    );
  }
  return { host, port };
}
