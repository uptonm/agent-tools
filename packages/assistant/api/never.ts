import type { ApiConfig } from "@agent-tools/internal/api";

export const never: ApiConfig["never"] = ({ path }) => {
  if (path === "/api/stream")
    return "An open stream never finishes as one tool call.";
  if (/^\/(?:auth|api\/(?:onboarding|hassio_auth))(?:[ /]|$)/.test(path)) {
    return "Home Assistant sign-in or account setup.";
  }
};
