import { defineTool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { listPicks } from "../db/picks";
import { listReposOn } from "../db/repos-on";
import { type Entry, listEntries } from "./entries";
import { inspect, missingGrants } from "./inspection";

const listInput = z.strictObject({});
const getInput = z.strictObject({ service: z.string().min(1).max(100) });

async function connectorRecord(
  userId: string,
  { connector, isConnected, hasSaved }: Entry,
) {
  const { service, label, runsOn, connection } = connector;
  const href = `/connectors/${service}`;
  const configured = isConnected || hasSaved;
  const inspection = configured ? await inspect(connector, userId) : undefined;
  const missingPermissions = inspection
    ? missingGrants(inspection).map(({ label, level, tools }) => ({
        label,
        level,
        tools,
      }))
    : [];
  const result = inspection?.result;
  const errorCode = result && !result.ok ? result.error.code : undefined;
  const notifications = inspection?.notifications;
  const permissionHints =
    inspection?.permissions?.permissionHints?.map(({ label, level }) => ({
      label,
      level,
    })) ?? [];
  const picks = connection?.kind === "installed" ? connection.picks : undefined;
  const repos = service === "github" ? await listReposOn(userId) : undefined;
  const gone = new Set(
    repos?.filter(({ isGone }) => isGone).map(({ id }) => String(id)),
  );
  const resources =
    picks &&
    (await listPicks(userId, service)).map(({ id, name }) => ({
      id,
      name,
      availability: gone.has(id) ? "unavailable_at_last_sync" : "unchecked",
    }));

  const partial =
    permissionHints.length > 0 ||
    (notifications !== undefined && notifications.state === "blocked") ||
    (resources !== undefined &&
      (resources.length === 0 ||
        resources.some(
          ({ availability }) => availability === "unavailable_at_last_sync",
        )));
  let state = service === "github" ? "App connected" : "Working";
  if (!result || errorCode === "missing_key") state = "Not connected";
  else if (
    missingPermissions.length ||
    (errorCode === "unauthorized" && connection)
  )
    state = "Needs reauthorization";
  else if (errorCode === "home_box_offline")
    state = "Waiting on Home Connection";
  else if (errorCode) state = "Needs attention";
  else if (partial) state = "Partially available";

  return {
    service,
    label,
    href,
    runsOn,
    state,
    connectionCheck: result?.ok ? "passed" : (errorCode ?? "not_checked"),
    grantsChecked: Boolean(inspection?.permissions?.grants.length),
    partiallyAvailable: Boolean(
      result?.ok &&
        (partial ||
          (missingPermissions.length > 0 &&
            inspection?.permissions?.grants.some(({ granted }) => granted))),
    ),
    missingPermissions,
    ...(permissionHints.length > 0 && { permissionHints }),
    ...(missingPermissions.length > 0 && {
      permissionsHref: `${href}#permissions`,
    }),
    ...(notifications && {
      notifications,
      notificationsHref: `${href}#personal-access-token`,
    }),
    ...(picks && { resourceKind: picks.noun, switchedOn: resources }),
  };
}

async function listConnectors(userId: string) {
  const entries = await listEntries(userId);
  return {
    connectors: await Promise.all(
      entries.map((entry) => connectorRecord(userId, entry)),
    ),
  };
}

async function getConnector(
  userId: string,
  { service }: z.output<typeof getInput>,
) {
  const found = (await listEntries(userId)).find(
    ({ connector }) => connector.service === service,
  );
  if (!found)
    throw new ToolError("not_found", "No connector with that service ID.");
  return { connector: await connectorRecord(userId, found) };
}

const list = defineTool({
  name: "connectors_list",
  description:
    "Read the owner's connector states, missing grants, and switched-on resources. A successful check covers the service's status probe.",
  effect: "read",
  startsOff: true,
  input: listInput,
  run: (_, { userId }) => listConnectors(userId),
});
const get = defineTool({
  name: "connectors_get",
  description:
    "Read one connector by exact service ID, such as github. Missing permissions use the dashboard's names and identify affected tools where known.",
  effect: "read",
  startsOff: true,
  input: getInput,
  run: (input, { userId }) => getConnector(userId, input),
});

export const connectorTools = [list, get];

export function connectorsAnswer(
  tool: string,
  input: unknown,
  { userId }: { userId: string },
) {
  if (tool === list.name) return listConnectors(userId);
  if (tool === get.name) return getConnector(userId, getInput.parse(input));
  throw new Error("Unknown Connectors read.");
}
