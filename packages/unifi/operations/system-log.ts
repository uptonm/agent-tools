import type { LogCategory, UnifiClient } from "../client";
import type { UnifiRecord } from "../record";

const toRow = ({ timestamp, key, title_raw }: UnifiRecord) => ({
  time:
    typeof timestamp === "number" ? new Date(timestamp).toISOString() : null,
  key: key ?? null,
  title: title_raw ?? null,
});

/** The controller has no finished sentence for an entry, only a short title. */
export async function listLog(
  client: UnifiClient,
  category: LogCategory,
  limit: number,
) {
  const entries = await client.systemLog(category, limit);
  return entries.slice(0, limit).map(toRow);
}
