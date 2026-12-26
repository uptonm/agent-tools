import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { readUsageSocket } from "../usage-client";

const timestamp = z.iso.datetime({ offset: true });

// The VM exports only this projection. Check it again before it leaves Home Connection.
const report = z.object({
  cached: z.literal(true),
  providers: z.array(
    z
      .object({
        provider: z.string().regex(/^[a-z][a-zA-Z0-9._-]*$/),
        instanceNumber: z.int().min(1).max(99).optional(),
        checkedAt: timestamp,
        resetCredits: z.int().nonnegative().optional(),
        windows: z.array(
          z
            .object({
              kind: z.enum(["session", "weekly", "monthly", "other"]),
              usedPercent: z.number().min(0).max(100),
              resetsAt: timestamp.optional(),
              windowDurationMins: z.int().nonnegative().optional(),
            })
            .transform(({ usedPercent, ...window }) => ({
              ...window,
              remainingPercent: Number((100 - usedPercent).toFixed(2)),
            })),
        ),
      })
      .transform(({ instanceNumber, ...snapshot }) => ({
        ...snapshot,
        ...(instanceNumber !== undefined && {
          instanceLabel: `Instance ${instanceNumber}`,
        }),
      })),
  ),
});

export async function readUsageLimits(address: { host: string; port: number }) {
  const raw = await readUsageSocket(address);
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw badReport();
  }
  const parsed = report.safeParse(json);
  if (!parsed.success) {
    throw badReport();
  }
  return { providers: parsed.data.providers };
}

const badReport = () =>
  new ToolError(
    "upstream",
    "The T3 Code usage socket did not return a cached limits report. Check that T3 Code is running and the usage service uses the same version.",
  );
