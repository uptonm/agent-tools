import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  {
    name: "google/gmail/mail",
    label: "Gmail mail, drafts and labels",
    careful: "Changes mail",
  },
  {
    name: "google/gmail/forwarding",
    label: "Gmail forwarding and delegates",
    careful: "Hands mail to somebody else",
    note: "Forwarding, delegates, and a filter that forwards can hand somebody else the mail.",
  },
  {
    name: "google/gmail/settings",
    label: "Gmail settings and filters",
    careful: "Can throw mail away",
  },
  {
    name: "google/gmail/keys",
    label: "Gmail encryption keys",
    careful: "Makes a key",
  },
  {
    name: "google/calendar/events",
    label: "Calendar events",
    careful: "Sends to other people",
  },
  {
    name: "google/calendar/sharing",
    label: "Who sees a calendar",
    careful: "Shows days to others",
  },
  {
    name: "google/calendar/calendars",
    label: "Calendars themselves",
    careful: "Changes calendars",
  },
  {
    name: "google/drive/files",
    label: "Drive files and folders",
    careful: "Changes Drive",
  },
  {
    name: "google/drive/sharing",
    label: "Who may open a file",
    careful: "Shares with other people",
  },
  {
    name: "google/drive/comments",
    label: "Drive comments",
    careful: "Others may see it",
  },
  {
    name: "google/drive/revisions",
    label: "Earlier versions of a file",
    careful: "Changes a file",
  },
  { name: "google/drive/docs", label: "Docs", careful: "Changes a document" },
  { name: "google/drive/sheets", label: "Sheets", careful: "Changes a sheet" },
  {
    name: "google/drive/other",
    label: "Other Drive calls",
    careful: "Changes Drive",
  },
];

export const group: ApiConfig["group"] = ({ method, path }) => {
  if (path.startsWith("/gmail/")) {
    if (
      /\/settings\/(?:autoForwarding|forwardingAddresses|delegates)(?:\/|$)/.test(
        path,
      )
    )
      return "google/gmail/forwarding";
    if (path.includes("/settings/cse")) return "google/gmail/keys";
    if (path.includes("/settings/")) return "google/gmail/settings";
    return "google/gmail/mail";
  }
  if (path.startsWith("/calendar/")) {
    if (path.includes("/acl") || path.endsWith("/transferOwnership"))
      return "google/calendar/sharing";
    if (path.includes("/events") || path.includes("/freeBusy"))
      return "google/calendar/events";
    return "google/calendar/calendars";
  }
  if (path.startsWith("/v1/documents")) return "google/drive/docs";
  if (path.startsWith("/v4/spreadsheets")) return "google/drive/sheets";
  if (path.startsWith("/drive/")) {
    if (
      path.includes("/permissions") ||
      path.includes("/accessproposals") ||
      (method === "PATCH" && /\/revisions\/[^/]+$/.test(path))
    )
      return "google/drive/sharing";
    if (path.includes("/comments") || path.includes("/replies"))
      return "google/drive/comments";
    if (path.includes("/revisions")) return "google/drive/revisions";
    if (
      path.includes("/files") ||
      path.includes("/changes") ||
      path.endsWith("/about")
    )
      return "google/drive/files";
    return "google/drive/other";
  }
  throw new Error(`No Google group for ${path}.`);
};
