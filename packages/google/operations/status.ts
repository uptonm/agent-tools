import type { ConnectorInspection, Tool } from "@agent-tools/internal";
import { ACCESS, type Access, ALL_ACCESS } from "../access";
import { type ApiAccess, createGoogleClient, grantedAccess } from "../client";
import { accessOfTool } from "../google-tool";
import { getPrimaryCalendar } from "./calendar/calendars";
import { getStorage } from "./drive/about";
import { getProfile } from "./gmail/profile";

const labelsOf = (list: readonly Access[]) =>
  list.map((access) => ACCESS[access].label).join(", ");

const gigabytes = (bytes: string) => `${(Number(bytes) / 1e9).toFixed(1)} GB`;

/** Asks each product the user allowed whether it works, and for whom. */
export async function checkStatus(accessToken: string) {
  return (await readStatus(accessToken)).facts;
}

async function readStatus(accessToken: string) {
  const granted = await grantedAccess(accessToken);
  const missing = ALL_ACCESS.filter((access) => !granted.includes(access));
  const ask = async <Answer>(
    access: ApiAccess,
    run: (client: ReturnType<typeof createGoogleClient>) => Promise<Answer>,
  ) =>
    granted.includes(access)
      ? run(createGoogleClient(accessToken, access))
      : undefined;

  const [profile, calendar, storage] = await Promise.all([
    ask("gmail", getProfile),
    ask("calendar", getPrimaryCalendar),
    ask("drive", getStorage),
  ]);
  const { storageUsage: used, storageLimit: limit } = storage ?? {};
  const facts = {
    account: profile?.emailAddress ?? calendar?.id ?? storage?.user ?? null,
    access: labelsOf(granted),
    notGranted: missing.length > 0 ? `Not allowed: ${labelsOf(missing)}` : null,
    timeZone: calendar?.timeZone ?? null,
    storage: used
      ? `${gigabytes(used)} used${limit ? ` of ${gigabytes(limit)}` : ""}`
      : null,
  };
  return { facts, granted };
}

export async function inspectPermissions(
  accessToken: string,
  tools: readonly Tool[],
): Promise<ConnectorInspection> {
  const { facts, granted } = await readStatus(accessToken);
  return {
    facts,
    grants: ALL_ACCESS.map((access) => ({
      label: ACCESS[access].label,
      granted: granted.includes(access),
      tools: tools
        .filter(({ name }) => accessOfTool(name) === access)
        .map(({ name }) => name),
    })),
  };
}
