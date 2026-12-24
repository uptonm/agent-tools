import { z } from "zod";
import type { LinearContext } from "../connect";
import { findTeamIfGiven } from "./find/team";

const WHO = `query Who { viewer { name email } organization { name } }`;

const whoSchema = z.object({
  viewer: z.object({ name: z.string(), email: z.string() }),
  organization: z.object({ name: z.string() }),
});

/** Whether the key works, whose it is, and whether the default team exists. */
export async function checkStatus({ client, defaultTeam }: LinearContext) {
  const { viewer, organization } = await client.query(WHO, {}, whoSchema);
  const team = await findTeamIfGiven(client, defaultTeam);
  return {
    user: viewer.name,
    email: viewer.email,
    organization: organization.name,
    defaultTeam: team?.key ?? null,
  };
}
