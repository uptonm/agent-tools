import { readFields, type ToolContext } from "@agent-tools/internal";
import { createSonosClient, type SonosClient } from "./client";

export const fields = {
  subnet: {
    label: "speaker subnet",
    kind: "setting",
    required: false,
    help: "The network your speakers are on, such as 10.0.10.0/24, or the address of one speaker. Leave it empty when they are on the same network as the machine at home.",
  },
} as const;

export async function connect(context: ToolContext): Promise<SonosClient> {
  const { subnet } = await readFields("sonos", fields, context);
  return createSonosClient(subnet);
}
