import { describeChanges, type Plan, ToolError } from "@agent-tools/internal";
import { type BeszelClient, quote } from "../client";
import { findSystem, listSystems, type System } from "./systems";

const COLLECTION = "systems";

/** Not whether it's up. That changes by itself, and an approval only counts for what the owner saw. */
const describe = ({ name, host, port }: System) =>
  `${name}, at ${host}${port ? `:${port}` : ""}`;

/** Two systems with one name could no longer be told apart by it. */
function refuseTaken(systems: readonly System[], name: string) {
  const taken = systems.find(
    (system) => system.name.toLowerCase() === name.toLowerCase(),
  );
  if (!taken) return;
  throw new ToolError(
    "invalid_input",
    `Another system is called ${taken.name} (${taken.id}) already.`,
  );
}

export async function planNewSystem(
  client: BeszelClient,
  { name, host, port }: { name: string; host: string; port: number },
): Promise<Plan> {
  const systems = await listSystems(client);
  refuseTaken(systems, name);
  const same = systems.find(
    (system) => system.host === host && system.port === String(port),
  );
  if (same) {
    throw new ToolError(
      "invalid_input",
      `Beszel watches that address already, as ${same.name}.`,
    );
  }
  return {
    description: `Would add ${name}, and the hub would connect to ${host} on port ${port} from then on. Beszel's agent has to run there, with the hub's key.`,
    async apply() {
      const users = [await client.userId()];
      const record = { name, host, port: String(port), users };
      await client.send("POST", `/api/collections/${COLLECTION}/records`, {
        ...record,
      });
      return {
        system: { name, host, port: String(port), status: "pending" },
        note: "It stays pending until Beszel's agent answers there. Beszel's own page, under Add System, has the key and the command for it.",
      };
    },
  };
}

export async function planRename(
  client: BeszelClient,
  { system: ref, name }: { system: string; name: string },
): Promise<Plan> {
  const systems = await listSystems(client);
  const system = await findSystem(client, ref);
  refuseTaken(
    systems.filter(({ id }) => id !== system.id),
    name,
  );
  return {
    description: [
      `${describe(system)}:`,
      ...describeChanges([{ name: "Name", before: system.name, after: name }]),
    ].join("\n"),
    async apply() {
      await client.sendTo("PATCH", COLLECTION, system.id, { name });
      return { system: { id: system.id, name, was: system.name } };
    },
  };
}

export async function planPause(
  client: BeszelClient,
  { system: ref }: { system: string },
): Promise<Plan> {
  const system = await findSystem(client, ref);
  const { id, name } = system;
  return {
    description:
      system.status === "paused"
        ? `${name} is paused already.`
        : `Beszel would stop watching ${describe(system)}. None of its alerts fire until it's resumed.`,
    async apply() {
      if (system.status !== "paused") {
        await client.sendTo("PATCH", COLLECTION, id, { status: "paused" });
      }
      return { system: { id, name, status: "paused" } };
    },
  };
}

export async function planResume(
  client: BeszelClient,
  { system: ref }: { system: string },
): Promise<Plan> {
  const system = await findSystem(client, ref);
  const { id, name } = system;
  if (system.status !== "paused") {
    throw new ToolError(
      "invalid_input",
      `${name} isn't paused. It's ${system.status}.`,
    );
  }
  return {
    description: `Beszel would watch ${describe(system)} again.`,
    async apply() {
      // The hub makes it up or down once it has asked the agent.
      await client.sendTo("PATCH", COLLECTION, id, { status: "pending" });
      return { system: { id, name, status: "pending" } };
    },
  };
}

export async function planSystemDeletion(
  client: BeszelClient,
  { system: ref }: { system: string },
): Promise<Plan> {
  const system = await findSystem(client, ref);
  const { id, name } = system;
  const alerts = await client.count("alerts", `system=${quote(id)}`);
  return {
    description: `Would delete ${describe(system)}, with everything Beszel recorded about it, and your alerts on it: ${alerts}. That can't be undone.`,
    async apply() {
      await client.sendTo("DELETE", COLLECTION, id);
      return { deleted: { id, name } };
    },
  };
}
