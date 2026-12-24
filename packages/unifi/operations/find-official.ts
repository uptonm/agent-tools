import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";
import { isSameMac } from "./find-one";

const rowSchema = z.object({
  id: z.string(),
  macAddress: z.string().nullish(),
});

/**
 * The path of a device or client in the official API, which has its own IDs.
 * The MAC address is the only thing both APIs agree on.
 */
export async function findOfficialPath(
  client: UnifiClient,
  kind: "devices" | "clients",
  mac: string,
): Promise<string> {
  const rows = await client.official.list(kind, rowSchema);
  const row = rows.find(({ macAddress }) => isSameMac(macAddress ?? "", mac));
  if (row) return `${kind}/${pathPart(row.id)}`;
  throw new ToolError(
    "not_found",
    `UniFi's official API doesn't list ${mac} under ${kind}.`,
  );
}
