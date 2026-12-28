import { ToolError } from "@agent-tools/internal";
import { t3Code, usageLimits } from "@agent-tools/t3-code";
import { z } from "zod";
import { callOnHomeBox } from "../home-box/call";

const timestamp = z.iso.datetime({ offset: true });
const report = z.object({
  providers: z.array(
    z.object({
      provider: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
      instanceLabel: z.string().regex(/^Instance [1-9][0-9]*$/),
      checkedAt: timestamp,
      resetCredits: z.int().nonnegative().optional(),
      windows: z.array(
        z.object({
          kind: z.enum(["session", "weekly", "monthly", "other"]),
          remainingPercent: z.number().min(0).max(100),
          resetsAt: timestamp.optional(),
          windowDurationMins: z.int().nonnegative().optional(),
        }),
      ),
    }),
  ),
});

export type Plan = z.output<typeof report>["providers"][number];
export type PlanWindow = Plan["windows"][number];
export type Limits =
  | { status: "available"; plans: Plan[] }
  | { status: "setup" | "address" | "update" | "unavailable" };

/** The plan figure is stale after 30 minutes or once a reported window resets. */
export function planIsStale(plan: Plan, now: number) {
  return (
    now - Date.parse(plan.checkedAt) >= 30 * 60_000 ||
    plan.windows.some(({ resetsAt }) => resetsAt && Date.parse(resetsAt) <= now)
  );
}

/** Read the projected limits for the signed-in owner through the same path as the tool. */
export async function readPageLimits(userId: string): Promise<Limits> {
  try {
    const parsed = report.safeParse(
      await callOnHomeBox(userId, t3Code, usageLimits, {}),
    );
    if (parsed.success) {
      return { status: "available", plans: parsed.data.providers };
    }
  } catch (error) {
    if (error instanceof ToolError) {
      if (error.code === "missing_key") return { status: "setup" };
      if (error.code === "invalid_input") return { status: "address" };
      if (error.code === "home_box_outdated") return { status: "update" };
    }
  }
  return { status: "unavailable" };
}
