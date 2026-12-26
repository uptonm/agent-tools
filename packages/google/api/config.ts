import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://www.googleapis.com/discovery/v1/apis/gmail/v1/rest",
  urls: [
    "https://www.googleapis.com/discovery/v1/apis/gmail/v1/rest",
    "https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest",
    "https://www.googleapis.com/discovery/v1/apis/drive/v3/rest",
    "https://www.googleapis.com/discovery/v1/apis/docs/v1/rest",
    "https://www.googleapis.com/discovery/v1/apis/sheets/v4/rest",
  ],
  groups,
  group,
  never,
  input: ({ path }, input) =>
    path === "/v4/spreadsheets/{spreadsheetId}/values/{range}:clear" &&
    input.at === "path" &&
    input.name === "range"
      ? { ...input, allowColonBeforeVerb: true }
      : input,
  bodySecret: ({ path }, name) =>
    (path.includes("/smimeInfo") &&
      /^(?:key|pem|pkcs12|encryptedKeyPassword)$/i.test(name)) ||
    (path.includes("/settings/sendAs") && name === "password") ||
    (path.endsWith("/settings/cse/keypairs") &&
      name === "privateKeyMetadata") ||
    (/^\/calendar\/v3\/calendars\/[^/]+\/events(?:\/|$)/.test(path) &&
      /^(?:uri|accessCode|meetingCode|passcode|pin|password|signature)$/i.test(
        name,
      )) ||
    (/\/(?:watch|channels\/stop)$/.test(path) &&
      (name === "token" || name === "address")),
  careful: ({ method, path }) => {
    if (path.endsWith("/watch")) return "Sends changes to another address";
    if (
      method === "PUT" &&
      path === "/gmail/v1/users/{userId}/settings/vacation"
    )
      return "Sends to other people";
    if (
      path.endsWith("/batchDelete") ||
      (method === "POST" &&
        /(?:\/clear|:clear|:batchClear|:batchClearByDataFilter)$/.test(path))
    )
      return "Deletes";
    if (method === "POST" && path.endsWith("/delegates"))
      return "Lets somebody read and send your mail";
    if (/\/sendAs(?:\/[^/]+(?:\/verify)?)?$/.test(path))
      return "Changes who your mail comes from";
    if (
      path.endsWith(":resolve") ||
      path.endsWith("/transferOwnership") ||
      (method === "PATCH" && /\/revisions\/[^/]+$/.test(path))
    )
      return "Changes who gets in";
    return undefined;
  },
  ours: ours as ApiConfig["ours"],
  safe: [
    {
      method: "GET",
      path: "/drive/v3/changes/startPageToken",
      reason: "A page token for listing later changes, not a secret.",
    },
  ],
  writeGets: [
    {
      method: "GET",
      path: "/drive/v3/files/generateIds",
      reason: "Allocates IDs for later file creation or copying.",
    },
  ],
  readPosts: [
    {
      method: "POST",
      path: "/v4/spreadsheets/{spreadsheetId}:getByDataFilter",
      reason:
        "Gets the spreadsheet. The body only names which parts to return.",
    },
    {
      method: "POST",
      path: "/v4/spreadsheets/{spreadsheetId}/developerMetadata:search",
      reason: "Searches developer metadata. It does not change the sheet.",
    },
    {
      method: "POST",
      path: "/v4/spreadsheets/{spreadsheetId}/values:batchGetByDataFilter",
      reason: "Gets cell values. The body only names which ranges to return.",
    },
  ],
};
