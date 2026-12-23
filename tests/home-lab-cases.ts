import type { ConnectorCase } from "./connector-cases";
import { BESZEL_EMAIL, BESZEL_PASSWORD, startFakeBeszel } from "./fake-beszel";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";

interface HomeLabCase extends Omit<ConnectorCase, "fields"> {
  /** Starts a fake device. The fields say where it is and how to get in. */
  start(): { fields: Record<string, string>; stop(): Promise<void> };
}

/** Fixed, because the CLI and MCP must be asked for the same window. */
const AN_HOUR_AGO = new Date(Date.now() - 3_600_000).toISOString();

/** Run by home-box.test.ts, through the compiled CLI and MCP, and the real `serve`. */
export const HOME_LAB_CASES: HomeLabCase[] = [
  {
    service: "assistant",
    start() {
      const { address, stop } = startFakeHomeAssistant();
      return { fields: { address, token: ASSISTANT_TOKEN }, stop };
    },
    secrets: [ASSISTANT_TOKEN],
    calls: {
      assistant_get_config: {},
      assistant_trigger_automation: { entity: "automation.morning" },
    },
  },
  {
    service: "beszel",
    start() {
      const { address, stop } = startFakeBeszel();
      return {
        fields: { address, email: BESZEL_EMAIL, password: BESZEL_PASSWORD },
        stop,
      };
    },
    secrets: [BESZEL_PASSWORD],
    calls: {
      beszel_get_overview: {},
      beszel_list_systems: { status: "down" },
      beszel_get_system: { system: "boris" },
      beszel_get_metrics: { system: "boris", since: AN_HOUR_AGO, max: 2 },
      beszel_get_disk_health: { system: "boris" },
      beszel_list_containers: { system: "boris", limit: 1 },
      beszel_get_container: { system: "boris", container: "caddy" },
      beszel_get_container_metrics: {
        system: "boris",
        container: "caddy",
        since: AN_HOUR_AGO,
      },
      beszel_list_alerts: { system: "boris", active: true },
    },
  },
];
