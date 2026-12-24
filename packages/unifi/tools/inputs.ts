import { z } from "zod";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

export const deviceRef = text().describe(
  "The device's MAC address or exact name.",
);

export const clientRef = text().describe(
  "The client's MAC address, exact name or hostname, or its IP address while it's connected. Refused when several match.",
);

export const limit = z
  .int()
  .min(1)
  .max(500)
  .default(50)
  .describe("How many to return at most, newest first.");

export const full = z
  .boolean()
  .default(false)
  .describe(
    "Return every field the controller has. This can be very long, so prefer the matching get command for one item.",
  );
