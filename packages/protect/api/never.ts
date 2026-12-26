import type { ApiConfig } from "@agent-tools/internal/api";

export const never: ApiConfig["never"] = ({ method, path }) => {
  if (
    (method === "POST" || method === "PATCH") &&
    /^\/v1\/external\/arm-profiles(?:\/[^/]+)?$/i.test(path)
  ) {
    return "This request can set the PINs used to arm or disarm Protect.";
  }
  if (
    method === "POST" &&
    /^\/v1\/alarm-manager\/webhook\/[^/]+$/i.test(path)
  ) {
    return "The webhook path contains the alarm trigger credential.";
  }
  if (
    method === "POST" &&
    /^\/v1\/cameras\/[^/]+\/disable-mic-permanently$/i.test(path)
  ) {
    return "Permanently disabling the microphone requires a destructive tool.";
  }
  if (method === "GET" && path.startsWith("/v1/subscribe/")) {
    return "This call opens a WebSocket subscription.";
  }
  if (method === "GET" && /^\/v1\/cameras\/[^/]+\/rtsps-stream$/.test(path)) {
    return "This call returns private camera stream URLs.";
  }
};
