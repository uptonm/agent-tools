import type { ApiConfig } from "@agent-tools/internal/api";

export const never: ApiConfig["never"] = ({ method, path }) => {
  if (path === "/api/beszel/create-user")
    return "Creates the hub's first sign-in.";
  if (path === "/api/beszel/agent-connect")
    return "Starts an agent sign-in over a WebSocket.";
  if (path === "/api/beszel/config-yaml")
    return "The YAML export includes agent credentials.";
  if (path === "/api/beszel/systemd/logs")
    return "The service journal is free text and can contain passwords or private webhook addresses.";
  if (path === "/api/beszel/universal-token" || path === "/api/beszel/getkey") {
    return "The endpoint is for retrieving or managing agent keys.";
  }
  if (
    /^\/api\/collections\/(?:fingerprints|universal_tokens)(?:\/|$)/.test(
      path,
    ) &&
    method !== "DELETE"
  ) {
    return "The agent records can return credentials or fingerprints.";
  }
  if (
    /^\/api\/collections\/users\/(?:auth-|request-|confirm-|impersonate)/.test(
      path,
    )
  ) {
    return "An account sign-in or credential change.";
  }
};
