import { ACCESS, type Access, ALL_ACCESS } from "../access";
import {
  createGoogleClient,
  type GoogleCredentials,
  grantedAccess,
} from "../client";
import { getPrimaryCalendar } from "./calendar/calendars";
import { getStorage } from "./drive/about";
import { getProfile } from "./gmail/profile";

const labelsOf = (list: readonly Access[]) =>
  list.map((access) => ACCESS[access].label).join(", ");

const gigabytes = (bytes: string) => `${(Number(bytes) / 1e9).toFixed(1)} GB`;

/** Asks each product the user allowed whether it works, and for whom. */
export async function checkStatus(credentials: GoogleCredentials) {
  const granted = await grantedAccess(credentials);
  const missing = ALL_ACCESS.filter((access) => !granted.includes(access));
  const ask = async <Answer>(
    access: Access,
    run: (client: ReturnType<typeof createGoogleClient>) => Promise<Answer>,
  ) =>
    granted.includes(access)
      ? run(createGoogleClient(credentials, access))
      : undefined;

  const [profile, calendar, storage] = await Promise.all([
    ask("gmail", getProfile),
    ask("calendar", getPrimaryCalendar),
    ask("drive", getStorage),
  ]);
  const { storageUsage: used, storageLimit: limit } = storage ?? {};
  return {
    account: profile?.emailAddress ?? calendar?.id ?? storage?.user ?? null,
    access: labelsOf(granted),
    notGranted: missing.length > 0 ? `Not allowed: ${labelsOf(missing)}` : null,
    timeZone: calendar?.timeZone ?? null,
    storage: used
      ? `${gigabytes(used)} used${limit ? ` of ${gigabytes(limit)}` : ""}`
      : null,
  };
}
