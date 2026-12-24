import { z } from "zod";

/** Fields Kuma may leave out or empty, which read as null. */
export const optionalText = z.string().min(1).nullable().catch(null);
/** Without a name and password that somebody put into it. */
export const optionalUrl = optionalText.transform(
  (url) => url?.replace(/\/\/[^/?#]*@/, "//…@") ?? null,
);
export const optionalNumber = z.number().nullable().catch(null);

const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/;

/** Reads Kuma's `2026-07-17 09:22:00.123`, which has no zone of its own. */
export function toIso(value: string, zone = "Z"): string | null {
  const text = value.replace(" ", "T");
  const date = new Date(HAS_ZONE.test(text) ? text : `${text}${zone}`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export const optionalDate = z
  .string()
  .transform((value) => toIso(value))
  .nullable()
  .catch(null);

export const toPercent = (ratio: number) => Math.round(ratio * 10_000) / 100;
