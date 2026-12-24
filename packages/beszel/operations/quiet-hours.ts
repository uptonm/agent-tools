import { type Plan, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { type BeszelClient, quote } from "../client";
import { optionalDate, optionalText } from "./fields";
import { findSystem } from "./systems";

/** Times when Beszel sends this user no notifications. It still watches. */
const COLLECTION = "quiet_hours";
const LIMIT = 200;

const quietHoursSchema = z
  .object({
    id: z.string().min(1),
    type: z.enum(["one-time", "daily"]),
    system: optionalText,
    start: optionalDate,
    end: optionalDate,
    expand: z
      .object({ system: z.object({ name: optionalText }) })
      .nullable()
      .catch(null),
  })
  .transform(({ type, expand, system, ...hours }) => ({
    ...hours,
    daily: type === "daily",
    /** Null when they count for every system. */
    systemId: system,
    systemName: expand?.system.name ?? null,
  }));
type QuietHours = z.output<typeof quietHoursSchema>;

export const listQuietHours = (client: BeszelClient) =>
  client.list(COLLECTION, quietHoursSchema, {
    limit: LIMIT,
    sort: "-start",
    expand: "system",
  });

const minuteOf = (time: string) => time.slice(11, 16);

/** The hub only looks at the hours and minutes of daily ones, in UTC. */
function describe({
  daily,
  systemId,
  systemName,
  start,
  end,
}: Omit<QuietHours, "id">): string {
  const about = systemId ? (systemName ?? systemId) : "every system";
  const [from = "?", to = "?"] = [start, end].map((time) =>
    time
      ? daily
        ? minuteOf(time)
        : `${time.slice(0, 10)} ${minuteOf(time)}`
      : undefined,
  );
  return `no notifications about ${about}, ${daily ? "every day " : ""}from ${from} to ${to} UTC`;
}

export async function planQuietHours(
  client: BeszelClient,
  input: {
    system?: string;
    start: string;
    end: string;
    daily: boolean;
  },
): Promise<Plan> {
  const { daily } = input;
  const [start, end] = [input.start, input.end].map((time) =>
    new Date(time).toISOString(),
  ) as [string, string];
  if (daily && minuteOf(start) === minuteOf(end)) {
    throw new ToolError(
      "invalid_input",
      "Daily quiet hours need an end at another time of day than the start.",
    );
  }
  if (!daily && end <= start) {
    throw new ToolError("invalid_input", "The end must be after the start.");
  }
  if (!daily && Date.parse(end) <= Date.now()) {
    throw new ToolError("invalid_input", "The end is in the past already.");
  }
  const system =
    input.system === undefined
      ? undefined
      : await findSystem(client, input.system);
  const hours = {
    daily,
    systemId: system?.id ?? null,
    systemName: system?.name ?? null,
    start,
    end,
  };
  const note = daily
    ? " Beszel keeps these in UTC, so where clocks change for summer they move by an hour."
    : "";
  return {
    description: `Would mean ${describe(hours)}, also when something is down.${note}`,
    async apply() {
      await client.send("POST", `/api/collections/${COLLECTION}/records`, {
        user: await client.userId(),
        system: system?.id ?? "",
        type: daily ? "daily" : "one-time",
        start,
        end,
      });
      return { quietHours: hours };
    },
  };
}

export async function planQuietHoursDeletion(
  client: BeszelClient,
  { id }: { id: string },
): Promise<Plan> {
  const [hours] = await client.list(COLLECTION, quietHoursSchema, {
    limit: 1,
    filter: `id=${quote(id)}`,
    expand: "system",
  });
  if (!hours) {
    throw new ToolError(
      "not_found",
      `No quiet hours have the id "${id}". beszel_list_quiet_hours has them.`,
    );
  }
  return {
    description: `Would delete these: ${describe(hours)}.`,
    async apply() {
      await client.sendTo("DELETE", COLLECTION, hours.id);
      return { deleted: hours };
    },
  };
}
