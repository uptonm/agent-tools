import { z } from "zod";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

export const deviceRef = text().describe(
  "The device's MAC address or exact name.",
);

export const clientRef = text().describe(
  "The client's MAC address, exact name or hostname, or its IP address while it's connected. Refused when several match.",
);

/** For something the user sets a name for. On one line, so that it can't pass for more of what the owner is shown. */
export const newName = text()
  .max(128)
  .regex(/^[^\p{Cc}\u2028\u2029]+$/u, "Must be on one line.")
  .describe("Its new name.");

export const portNumber = z
  .int()
  .min(1)
  .max(100)
  .describe("The port's number, from 1.");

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

export const onOff = z.enum(["on", "off"]);

export const ipv4 = z.ipv4();

const isPort = (text: string) => Number(text) >= 1 && Number(text) <= 65_535;

/** "443" or "8000-8010". */
export const isPortRange = (range: string) => {
  const [first = "", last = first, ...others] = range.split("-");
  return (
    others.length === 0 &&
    [first, last].every((each) => /^\d+$/.test(each) && isPort(each)) &&
    Number(first) <= Number(last)
  );
};

/** Several values in one text, because inputs are flat. */
export const list = () =>
  text().transform((value) =>
    value
      .split(",")
      .map((each) => each.trim())
      .filter(Boolean),
  );
