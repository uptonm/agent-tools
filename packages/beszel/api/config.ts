import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://github.com/henrygd/beszel/blob/v0.21.2/internal/hub/api.go",
  groups,
  group,
  never,
  bodySecret: ({ path }, name) =>
    path.startsWith("/api/collections/user_settings/records") &&
    /^(?:settings|notify|webhooks)$/i.test(name),
  ours: ours as ApiConfig["ours"],
  safe: [
    {
      method: "GET",
      path: "/api/beszel/info",
      reason:
        "The version check returns only the hub's public SSH key beside its version. The key field is hidden.",
    },
  ],
  writeGets: [
    {
      method: "GET",
      path: "/api/beszel/universal-token",
      reason:
        "The legacy endpoint can enable, disable or change the agent token.",
    },
    {
      method: "GET",
      path: "/api/beszel/agent-connect",
      reason: "Upgrades to a socket and signs an agent in.",
    },
  ],
};
