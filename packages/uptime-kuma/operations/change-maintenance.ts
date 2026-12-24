import { type Plan, ToolError, withWhatStays } from "@agent-tools/internal";
import { z } from "zod";
import { parseKuma } from "../client";
import { findPage } from "./change-incidents";
import type { Maintenance } from "./maintenance";
import { pickOne } from "./pick-one";
import type { KumaSession } from "./session";

/** Kuma takes it without a time zone, next to the zone that it's in. */
const inUtc = (time: string) => new Date(time).toISOString().slice(0, 19);
const show = (time: string) => `${inUtc(time).replace("T", " ").slice(0, 16)}`;

export async function planMaintenance(
  session: KumaSession,
  input: {
    title: string;
    description?: string;
    monitors: string[];
    start: string;
    end: string;
    page?: string;
  },
): Promise<Plan> {
  const { title, description = "", start, end } = input;
  if (Date.parse(end) <= Date.parse(start)) {
    throw new ToolError("invalid_input", "The end must be after the start.");
  }
  if (Date.parse(end) <= Date.now()) {
    throw new ToolError("invalid_input", "The end is in the past already.");
  }
  const monitors = input.monitors.map((ref) =>
    pickOne("monitor", session.monitors, ref),
  );
  const page =
    input.page === undefined ? undefined : findPage(session, input.page);
  const names = monitors.map(({ name }) => name).join(", ");
  return {
    description: [
      `From ${show(start)} to ${show(end)} UTC, Uptime Kuma would tell nobody when one of these goes down: ${names}.`,
      page
        ? `Everyone who can open the status page ${page.title ?? page.slug} (${page.slug}) would see the title and the description.`
        : "It shows on no status page.",
    ].join("\n"),
    async apply() {
      const added = await session.ask("addMaintenance", {
        title,
        description,
        strategy: "single",
        active: true,
        intervalDay: 1,
        dateRange: [inUtc(start), inUtc(end)],
        timeRange: [
          { hours: 2, minutes: 0 },
          { hours: 3, minutes: 0 },
        ],
        weekdays: [],
        daysOfMonth: [],
        cron: "30 3 * * *",
        durationMinutes: 60,
        timezoneOption: "UTC",
      });
      const { maintenanceID: id } = parseKuma(
        z.object({ maintenanceID: z.number() }),
        added,
      );
      try {
        const ids = monitors.map((monitor) => ({ id: Number(monitor.id) }));
        await session.ask("addMonitorMaintenance", id, ids);
        if (page) {
          await session.ask("addMaintenanceStatusPage", id, [{ id: page.id }]);
        }
      } catch (error) {
        // One without its monitors would look like it works.
        const isGone = await session.ask("deleteMaintenance", id).then(
          () => true,
          () => false,
        );
        return withWhatStays(
          isGone
            ? undefined
            : `The maintenance ${id} is there without all that it was meant for, and couldn't be deleted again. Delete it.`,
          () => Promise.reject(error),
        );
      }
      return {
        maintenance: {
          id,
          title,
          startsAt: new Date(start).toISOString(),
          endsAt: new Date(end).toISOString(),
          monitors: monitors.map(({ name }) => name),
          page: page?.slug ?? null,
        },
      };
    },
  };
}

/** Without what changes by itself: whether it's on now, and the next time of one that repeats. */
const describe = ({ title, strategy, timeslots }: Maintenance) => {
  const name = `"${title ?? "Without a title"}"`;
  if (strategy !== "single") return `${name}, which repeats (${strategy})`;
  const [slot] = timeslots;
  return slot?.startsAt
    ? `${name}, from ${show(slot.startsAt)} to ${slot.endsAt ? show(slot.endsAt) : "?"} UTC`
    : name;
};

export async function planMaintenanceDeletion(
  session: KumaSession,
  { id }: { id: number },
): Promise<Plan> {
  const maintenance = session.maintenances.find((each) => each.id === id);
  if (!maintenance) {
    throw new ToolError(
      "not_found",
      `No maintenance has the id ${id}. uptime-kuma_list_maintenances has them.`,
    );
  }
  return {
    description: `Would delete the maintenance ${describe(maintenance)}. Its monitors then warn as usual.`,
    async apply() {
      await session.ask("deleteMaintenance", id);
      return { deleted: { id, title: maintenance.title } };
    },
  };
}
