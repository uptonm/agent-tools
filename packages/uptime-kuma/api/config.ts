import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";

export const config: ApiConfig = {
  url: "https://github.com/louislam/uptime-kuma/tree/2.5.13/server/routers",
  groups,
  group,
  never,
  ours: [
    {
      method: "GET",
      path: "/api/status-page/{slug}",
      tools: ["uptime-kuma_get_page"],
    },
    {
      method: "GET",
      path: "/api/status-page/{slug}/manifest.json",
      tools: ["uptime-kuma_get_page"],
    },
    {
      method: "GET",
      path: "/api/status-page/heartbeat/{slug}",
      tools: ["uptime-kuma_list_checks", "uptime-kuma_get_summary"],
    },
  ],
  writeGets: [
    {
      method: "GET",
      path: "/api/push/{pushToken}",
      reason:
        "Records an inbound heartbeat and can change the monitor's status.",
    },
  ],
};
