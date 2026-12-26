import type { ApiConfig, ApiGroup } from "@agent-tools/internal/api";

export const groups: readonly ApiGroup[] = [
  { name: "assistant/health", label: "Home Assistant health" },
  { name: "assistant/config", label: "Your home's location and integrations" },
  {
    name: "assistant/states",
    label: "States and events in your home",
    careful: "Can trigger automations",
    mostIs: "ask",
    note: "Removing an entity state can trigger automations that watch it.",
  },
  {
    name: "assistant/logs",
    label: "Errors and configuration in your home",
    note: "Errors and configuration checks can show devices and activity in your home.",
  },
  {
    name: "assistant/cameras",
    label: "Camera pictures in your home",
  },
  { name: "assistant/history", label: "Activity and presence in your home" },
  { name: "assistant/calendars", label: "Calendars in your home" },
  {
    name: "assistant/actions",
    label: "Run actions in your home",
    careful: "Can control devices",
    note: "Actions can open doors and change what devices do in your home.",
    mostIs: "ask",
  },
];

export const group: ApiConfig["group"] = (_route, [tag]) => `assistant/${tag}`;
