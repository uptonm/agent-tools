const SCOPE = "https://www.googleapis.com/auth/";

/**
 * What the tools need from a Google account. Each scope has its own checkbox on
 * Google's consent page, so any of them can be missing. The first of `scopes`
 * is the one to ask for. The others do as well, such as the one that somebody
 * who connected earlier was asked for.
 */
export const ACCESS = {
  gmail: {
    label: "Gmail",
    scopes: [`${SCOPE}gmail.modify`],
    base: "https://gmail.googleapis.com/gmail/v1/users/me",
  },
  gmailSettings: {
    label: "Gmail settings and filters",
    scopes: [`${SCOPE}gmail.settings.basic`],
    base: "https://gmail.googleapis.com/gmail/v1/users/me",
  },
  calendar: {
    label: "Google Calendar",
    scopes: [`${SCOPE}calendar.readonly`],
    base: "https://www.googleapis.com/calendar/v3",
  },
  drive: {
    label: "Google Drive",
    scopes: [`${SCOPE}drive`, `${SCOPE}drive.readonly`],
    base: "https://www.googleapis.com/drive/v3",
  },
} as const;

export type Access = keyof typeof ACCESS;

export const ALL_ACCESS = Object.keys(ACCESS) as Access[];

/**
 * Everything to ask for, so that nobody has to connect again when the tools
 * that change events and files come. No tool uses `calendar.events` yet, so
 * a sign-in without it isn't missing anything. It can't list the calendars,
 * which is why it doesn't replace `calendar.readonly`.
 */
export const ALL_SCOPES = [
  ...ALL_ACCESS.map((access) => ACCESS[access].scopes[0]),
  `${SCOPE}calendar.events`,
];

/** Which kinds of access a space-separated list of scopes covers. */
export function accessIn(scopes: string): Access[] {
  const granted = new Set(scopes.split(" "));
  return ALL_ACCESS.filter((access) =>
    ACCESS[access].scopes.some((scope) => granted.has(scope)),
  );
}
