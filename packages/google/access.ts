const SCOPE = "https://www.googleapis.com/auth/";

/**
 * What the tools need from a Google account. Each scope has its own checkbox on
 * Google's consent page, so any of them can be missing. The first of `scopes`
 * is the one to ask for. The others do as well, such as the one that somebody
 * who connected earlier was asked for.
 */
export const ACCESS = {
  gmail: { label: "Gmail", scopes: [`${SCOPE}gmail.modify`] },
  gmailSettings: {
    label: "Gmail settings and filters",
    scopes: [`${SCOPE}gmail.settings.basic`],
  },
  calendar: {
    label: "Google Calendar",
    scopes: [`${SCOPE}calendar.readonly`],
  },
  calendarEvents: {
    label: "changing calendar events",
    scopes: [`${SCOPE}calendar.events`],
  },
  drive: {
    label: "Google Drive",
    scopes: [`${SCOPE}drive`, `${SCOPE}drive.readonly`],
  },
  driveFiles: {
    label: "changing files in Drive",
    scopes: [`${SCOPE}drive`],
  },
} as const;

export type Access = keyof typeof ACCESS;

export const ALL_ACCESS = Object.keys(ACCESS) as Access[];

/** Everything to ask for, once each. */
export const ALL_SCOPES = [
  ...new Set(ALL_ACCESS.map((access) => ACCESS[access].scopes[0])),
];

/** Which kinds of access a space-separated list of scopes covers. */
export function accessIn(scopes: string): Access[] {
  const granted = new Set(scopes.split(" "));
  return ALL_ACCESS.filter((access) =>
    ACCESS[access].scopes.some((scope) => granted.has(scope)),
  );
}
