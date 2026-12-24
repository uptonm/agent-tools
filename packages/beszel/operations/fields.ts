import { z } from "zod";

/** Fields the hub may leave out or empty, which read as null. */
export const optionalText = z.string().min(1).nullable().catch(null);
export const optionalNumber = z.number().nullable().catch(null);
export const loadAverage = z.array(z.number()).nullable().catch(null);

/** [sent, received] in bytes per second. */
export const bandwidth = z
  .tuple([z.number(), z.number()])
  .nullable()
  .catch(null);

/** PocketBase writes `2026-07-17 09:59:30.123Z`, and nothing for a date that isn't set. */
export const optionalDate = z
  .string()
  .transform((value) => {
    const date = new Date(value.replace(" ", "T"));
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  })
  .nullable()
  .catch(null);
