import type { AssistantClient } from "../client";

/** The last lines of Home Assistant's own log. The whole file can be larger than a tool may return. */
export async function tailErrorLog(client: AssistantClient, lines: number) {
  const text = await client.getText(
    "/api/error_log",
    "Home Assistant keeps no log file here. Look under Settings, System, Logs.",
  );
  const all = text.trimEnd().split("\n");
  return { log: all.slice(-lines).join("\n"), hasMore: all.length > lines };
}
