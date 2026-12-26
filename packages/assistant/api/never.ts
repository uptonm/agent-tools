import type { ApiConfig } from "@agent-tools/internal/api";

export const never: ApiConfig["never"] = ({ path }) => {
  if (path === "/api/stream")
    return "An open stream never finishes as one tool call.";
  if (
    path === "/api/template" ||
    path === "/api/intent/handle" ||
    path === "/api/conversation/process" ||
    /^\/api\/(?:events|services)\/[^/]/.test(path)
  ) {
    return "Free-form actions can bypass the setting for a specific device or automation.";
  }
  if (/^\/(?:auth|api\/(?:onboarding|hassio_auth))(?:[ /]|$)/.test(path)) {
    return "Home Assistant sign-in or account setup.";
  }
};
