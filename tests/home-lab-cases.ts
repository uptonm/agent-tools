import type { ConnectorCase } from "./connector-cases";
import { ASSISTANT_TOKEN, startFakeHomeAssistant } from "./fake-home-assistant";

interface HomeLabCase extends Omit<ConnectorCase, "fields"> {
  /** Starts a fake device. The fields say where it is and how to get in. */
  start(): { fields: Record<string, string>; stop(): Promise<void> };
}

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
];
