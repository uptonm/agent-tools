import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  { name: "beszel/hub", label: "Hub status and updates" },
  {
    name: "beszel/access",
    label: "Who can use the hub and its systems",
    careful: "Changes who gets in",
    mostIs: "ask",
    note: "These calls can change who can see a system or which agents connect.",
  },
  { name: "beszel/systems", label: "System inventory and metrics" },
  {
    name: "beszel/services",
    label: "Services, their logs and package updates",
  },
  { name: "beszel/containers", label: "Containers, their settings and logs" },
  {
    name: "beszel/disks",
    label: "Disks and ZFS",
    careful: "Refreshes disk data",
  },
  {
    name: "beszel/alerts",
    label: "Alerts and quiet hours",
    careful: "Can silence warnings",
  },
  {
    name: "beszel/notifications",
    label: "Where alerts and heartbeats go",
    careful: "Sends to other people",
    mostIs: "ask",
    note: "Notifications and heartbeats can send requests outside the hub.",
  },
  {
    name: "beszel/network",
    label: "Network checks from monitored systems",
    careful: "Changes network checks",
    mostIs: "ask",
    note: "Changing a network check can make a monitored system contact another address.",
  },
];

export const group: ApiConfig["group"] = (_route, [tag]) => `beszel/${tag}`;
