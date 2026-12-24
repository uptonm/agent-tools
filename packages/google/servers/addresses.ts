/** Google's own servers for agents: one for each product. */
export const SERVERS = {
  gmail: { label: "Gmail", host: "gmailmcp.googleapis.com" },
  calendar: { label: "Google Calendar", host: "calendarmcp.googleapis.com" },
  drive: { label: "Google Drive", host: "drivemcp.googleapis.com" },
  docs: { label: "Google Docs", host: "docsmcp.googleapis.com" },
  sheets: { label: "Google Sheets", host: "sheetsmcp.googleapis.com" },
} as const;

export type Server = keyof typeof SERVERS;
