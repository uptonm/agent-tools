import type { Connector, ToolResult } from "@agent-tools/internal";
import type { Entry } from "../connectors/entries";

export async function readDevices(
  userId: string,
  entries: Entry[],
  online: boolean,
  check: (connector: Connector, userId: string) => Promise<ToolResult>,
) {
  const local = entries.filter(
    ({ connector, isConnected }) =>
      isConnected && connector.runsOn === "home-box",
  );
  const devices = await Promise.all(
    local.map(async ({ connector, hasSaved }) => {
      const start = performance.now();
      const result = online ? await check(connector, userId) : null;
      const answering = result?.ok === true;
      return {
        connector,
        hasSaved,
        answering,
        unreachable:
          !online || (!result?.ok && result?.error.code === "home_box_offline"),
        response: answering ? Math.round(performance.now() - start) : null,
      };
    }),
  );
  // Connectors that work without settings only count when they answer.
  return devices.filter(({ hasSaved, answering }) => hasSaved || answering);
}

export type Device = Awaited<ReturnType<typeof readDevices>>[number];
