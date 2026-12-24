import type { BeszelClient } from "../client";
import { countActiveAlerts } from "./alerts";
import { listSystems } from "./systems";

/** Whether the sign-in works, and what this user can see. */
export async function checkStatus(client: BeszelClient) {
  const systems = await listSystems(client);
  const down = systems.filter(({ status }) => status === "down");
  return {
    systems: String(systems.length),
    down: down.map(({ name }) => name).join(", ") || null,
    activeAlerts: String(await countActiveAlerts(client)),
  };
}
