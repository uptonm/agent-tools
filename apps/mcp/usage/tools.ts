import { defineTool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { readPageUsageHistory } from "./history";
import { planIsStale, readPageLimits } from "./limits";
import { spendOf } from "./report";
import type { UsageSelection } from "./selection";
import { processed, uncached } from "./totals";

const usageInput = z.strictObject({
  days: z
    .int()
    .refine((value) => value === 7 || value === 30)
    .default(30),
  provider: z
    .string()
    .regex(/^[a-zA-Z]{1,24}$/)
    .optional(),
  model: z.string().min(1).max(128).optional(),
});

async function getUsage(
  userId: string,
  { days, provider, model }: z.output<typeof usageInput>,
) {
  if (model && !provider) {
    throw new ToolError(
      "invalid_input",
      "Choose a provider when filtering by model.",
    );
  }
  const range = days === 7 ? 7 : 30;
  const [planLimits, history] = await Promise.all([
    readPageLimits(userId),
    readPageUsageHistory(userId, range),
  ]);
  const now = Date.now();
  const limits =
    planLimits.status === "available"
      ? {
          status: planLimits.status,
          plans: planLimits.plans.map((plan) => ({
            ...plan,
            stale: planIsStale(plan, now),
          })),
        }
      : planLimits;
  const selection: UsageSelection = { days: range, provider, model };
  if (history.status === "unavailable")
    return { selection, limits, spend: history };

  const { status, snapshot } = history;
  const report = spendOf(snapshot, selection, status === "stale");
  return {
    selection,
    limits,
    spend: {
      status,
      sinceDay: snapshot.sinceDay,
      untilDay: snapshot.untilDay,
      readAt: snapshot.readAt,
      incompleteSources: snapshot.incompleteSources,
      pendingAccess: snapshot.pendingAccess,
      hasScopeData: !report.noScopeData,
      estimatedCostUsd: report.cost,
      sessions: report.sessions,
      records:
        report.noRecords || report.noScopeData ? null : report.total.records,
      unpricedRecords:
        report.noRecords || report.noScopeData
          ? null
          : report.total.unpricedRecords,
      tokens:
        report.noRecords || report.noScopeData
          ? null
          : {
              processed: processed(report.total),
              cachedInput: report.total.cachedInputTokens,
              uncachedInput: uncached(report.total),
              output: report.total.outputTokens,
            },
      cacheSavings: report.overview
        ? {
            status: snapshot.cacheSavingsStatus,
            usd:
              snapshot.cacheSavingsStatus === "unavailable"
                ? null
                : snapshot.cacheSavingsUsd,
          }
        : null,
      byProvider: report.chartSeries.map(({ provider, sessions, total }) => ({
        provider: provider.id,
        sessions: sessions ?? null,
        estimatedCostUsd:
          total.records > total.unpricedRecords ? total.costUsd : null,
        tokens: total.records ? processed(total) : null,
      })),
      byModel: report.models.map(({ provider, model, cost, tokens }) => ({
        provider,
        model: model ?? null,
        estimatedCostUsd: cost,
        tokens,
      })),
      byDay: report.days.map(({ id, cost, tokens }) => ({
        day: id,
        estimatedCostUsd: cost,
        tokens,
      })),
    },
  };
}

const get = defineTool({
  name: "usage_get",
  description:
    "Read the Usage page's provider plan limits, API-equivalent cost estimates, token totals and model and UTC day breakdowns. Choose 7 or 30 days and optionally a provider and model. Limits and spend report their availability separately. Unpriced records and incomplete sources can leave costs unknown.",
  effect: "read",
  startsOff: true,
  input: usageInput,
  run: (input, { userId }) => getUsage(userId, input),
});

export const usageTools = [get];

export function usageAnswer(
  tool: string,
  input: unknown,
  { userId }: { userId: string },
) {
  if (tool === get.name) return getUsage(userId, usageInput.parse(input));
  throw new Error(`No answer for ${tool}.`);
}
