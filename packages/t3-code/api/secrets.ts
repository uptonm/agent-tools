import type { ApiConnector } from "@agent-tools/internal/api";

// Bare codes and URLs signed for a specific action are credentials too.
const hidden =
  /^(?:code|pairing[-_]?code|webhook[-_]?url|upload[-_]?url|relative[-_]?url|hooks)$/i;
const serverSettings = /^(?:args|headers|env|oauth|url|command)$/i;
const signedPath = /(\/api\/(?:hooks|attachments\/upload)\/)[^\s<>"'`]+/gi;

export const secretField: NonNullable<ApiConnector["secretField"]> = (
  path,
  name,
) =>
  hidden.test(name) ||
  (/^\/mcp\/t3_project_/.test(path) && name === "scripts") ||
  (path === "/mcp/t3_mcp_servers_read" && serverSettings.test(name));

export const hideSignedUrls = (text: string): string =>
  text.replace(signedPath, "$1[hidden]");

export const answerField: NonNullable<ApiConnector["answerField"]> = (
  _call,
  _name,
  value,
) => (typeof value === "string" ? hideSignedUrls(value) : value);
