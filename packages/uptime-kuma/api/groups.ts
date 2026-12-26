import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  { name: "uptime-kuma/pages", label: "Public status pages and check history" },
  { name: "uptime-kuma/badges", label: "Public status and monitor badges" },
  {
    name: "uptime-kuma/push",
    label: "Incoming monitor heartbeats",
    careful: "Changes monitor history",
  },
];

export const group: ApiConfig["group"] = (_route, [tag]) =>
  `uptime-kuma/${tag}`;
