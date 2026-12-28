import {
  type Connector,
  type ToolContext,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import type { AgentCaller, MachineCaller } from "../auth/caller";
import { readSignIn } from "../connect/oauth-tokens";
import { pick, serverAppOf, settingsOf } from "../connect/saved";
import { readConnection } from "../db/connections";
import { dispatchOnMachine } from "../db/cordons";
import { neonKeyStore } from "../db/key-store";
import { listPicks } from "../db/picks";
import { isSeparateClerkKey } from "../server/settings";
import { ownHosts } from "./own-hosts";

/** What the user approved. Of a sign-in, tools get only its access token. */
async function readApproved(
  userId: string,
  connector: Connector,
): Promise<Values | undefined> {
  const { service, connection } = connector;
  return connection?.kind === "installed"
    ? readConnection(userId, service)
    : readSignIn(userId, connector);
}

/** The key that the user saved before there was a Connect button. Undefined unless it's complete. */
async function readOldFields(
  userId: string,
  { service, connection }: Connector,
): Promise<Values | undefined> {
  const names = connection?.oldFields;
  if (!names) return undefined;
  const old = pick(await neonKeyStore.read(userId, service), names);
  return names.every((name) => old[name]) ? old : undefined;
}

/** Whether some tools work without a sign-in, because of what the user entered instead. */
async function worksWithout(
  userId: string,
  { service, connection }: Connector,
): Promise<boolean> {
  if (connection?.kind !== "password" || !connection.without) return false;
  const saved = await neonKeyStore.read(userId, service);
  return connection.without.fields.every((name) => saved[name]);
}

/** The connection, and what the client needs of the server's app. */
async function readConnected(
  userId: string,
  connector: Connector,
): Promise<Values> {
  const { label, connection } = connector;
  if (!connection) return {};
  const approved = await readApproved(userId, connector);
  if (!approved) {
    const old = await readOldFields(userId, connector);
    if (old) return old;
    if (await worksWithout(userId, connector)) return {};
    throw new ToolError(
      "missing_key",
      `${label} isn't connected. Connect it on the Connectors page.`,
    );
  }
  const app = serverAppOf(connector);
  return {
    ...pick(app, connection.app?.forTools ?? []),
    ...approved,
    ...(await readPicks(userId, connector)),
  };
}

/** What the user switched on, for a service where they do that. Read for each call, also one that they approved long before it runs. */
async function readPicks(
  userId: string,
  { service, connection }: Connector,
): Promise<Values> {
  if (connection?.kind !== "installed" || !connection.picks) return {};
  const on = await listPicks(userId, service);
  return { [connection.picks.field]: on.map(({ id }) => id).join(",") };
}

/** What one connector's tools get to work with: this user's values for this service, to read. */
export function toolContext(userId: string, connector: Connector): ToolContext {
  return {
    userId,
    ownHosts: () => ownHosts(userId),
    ...(connector.service === "clerk" && {
      clerkOwner: async () => (await import("../auth/clerk")).clerkOwner(),
      isSeparateClerkKey,
    }),
    ...(connector.service === "t3-code" && {
      dispatchOnMachine: <T>(
        machine: { id: string; name?: string },
        send: () => Promise<T>,
      ) => dispatchOnMachine(userId, machine, send),
    }),
    keys: {
      async read(askedUser, askedService) {
        const { service } = connector;
        if (askedUser !== userId || askedService !== service) {
          throw new Error(`${service} asked for keys that aren't its own.`);
        }
        return {
          ...(await settingsOf(userId, connector)),
          ...(await readConnected(userId, connector)),
        };
      },
    },
  };
}

/** Whose call it is, and which agent or machine makes it. */
export type CalledBy =
  Pick<AgentCaller, "kind" | "userId" | "agentId" | "machine"> | MachineCaller;

/**
 * What the tools of a part of Agent Tools itself get to work with: who calls
 * them, and no keys of any service.
 */
export function ownContext(caller: CalledBy): ToolContext {
  return {
    userId: caller.userId,
    calledBy:
      caller.kind === "agent"
        ? {
            agentId: caller.agentId,
            ...(caller.machine && { onMachine: true }),
          }
        : { machineId: caller.machineId },
    keys: {
      async read() {
        throw new Error("A part of Agent Tools itself has no keys.");
      },
    },
  };
}
