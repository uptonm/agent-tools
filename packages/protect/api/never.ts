import type { ApiConfig } from "@agent-tools/internal/api";

export const never: ApiConfig["never"] = ({ method, path }) => {
  if (method === "GET" && path.startsWith("/v1/subscribe/")) {
    return "This call opens a WebSocket subscription.";
  }
  if (method === "GET" && /^\/v1\/cameras\/[^/]+\/rtsps-stream$/.test(path)) {
    return "This call returns private camera stream URLs.";
  }
};
