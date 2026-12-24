import { z } from "zod";
import { optionalNumber, optionalText, toIso } from "./fields";

const slotSchema = z.object({ startDate: optionalText, endDate: optionalText });

/** A one-off window's times are local to its own time zone. Recurring ones are ISO. */
export const maintenanceSchema = z
  .object({
    id: optionalNumber,
    title: optionalText,
    description: optionalText,
    strategy: optionalText,
    status: optionalText,
    timezone: optionalText,
    timezoneOffset: z
      .string()
      .regex(/^[+-]\d{2}:\d{2}$/)
      .nullable()
      .catch(null),
    durationMinutes: optionalNumber,
    timeslotList: z.array(slotSchema).catch([]),
  })
  .transform(({ timeslotList, ...maintenance }) => {
    const zone = maintenance.timezoneOffset ?? "Z";
    return {
      ...maintenance,
      timeslots: timeslotList.map(({ startDate, endDate }) => ({
        startsAt: startDate && toIso(startDate, zone),
        endsAt: endDate && toIso(endDate, zone),
      })),
    };
  });

export type Maintenance = z.output<typeof maintenanceSchema>;
