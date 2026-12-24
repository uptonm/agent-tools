import { z } from "zod";

/** Inputs that several tools share, so they read the same everywhere. */

export const monitor = z
  .string()
  .trim()
  .min(1)
  .describe(
    "The monitor's id or exact name, in any case. Refused when several match.",
  );

export const text = () => z.string().trim().min(1);

export const monitorName = text()
  .max(150)
  .describe("What to call it. No other monitor may have the name.");

export const address = text().max(2000);

export const interval = z
  .int()
  .min(20)
  .max(86_400)
  .describe("Seconds between two checks.");

export const retries = z
  .int()
  .min(0)
  .max(100)
  .describe("How often to try again before it counts as down.");

export const page = text()
  .optional()
  .describe(
    "The status page's name in its address: home, for /status/home. Defaults to the one on the Connectors page, or the only one there is.",
  );

export const time = (which: string) =>
  z.iso
    .datetime({ offset: true })
    .describe(`The ${which}, with a time zone: 2026-12-24T22:00:00-05:00.`);
