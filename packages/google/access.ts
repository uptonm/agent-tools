/**
 * What the tools need from a Google account. Each has its own checkbox on
 * Google's consent page, so any of them can be missing.
 */
export const ACCESS = {
  gmail: {
    label: "Gmail",
    scope: "https://www.googleapis.com/auth/gmail.modify",
    base: "https://gmail.googleapis.com/gmail/v1/users/me",
  },
  gmailSettings: {
    label: "Gmail settings and filters",
    scope: "https://www.googleapis.com/auth/gmail.settings.basic",
    base: "https://gmail.googleapis.com/gmail/v1/users/me",
  },
  calendar: {
    label: "Google Calendar",
    scope: "https://www.googleapis.com/auth/calendar.readonly",
    base: "https://www.googleapis.com/calendar/v3",
  },
  drive: {
    label: "Google Drive",
    scope: "https://www.googleapis.com/auth/drive.readonly",
    base: "https://www.googleapis.com/drive/v3",
  },
} as const;

export type Access = keyof typeof ACCESS;

export const ALL_ACCESS = Object.keys(ACCESS) as Access[];

/** Which kinds of access a space-separated list of scopes covers. */
export function accessIn(scopes: string): Access[] {
  const granted = new Set(scopes.split(" "));
  return ALL_ACCESS.filter((access) => granted.has(ACCESS[access].scope));
}
