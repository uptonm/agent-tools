import type { UsageDays } from "@agent-tools/t3-code/usage-history";

export type UsageSelection = {
  days: UsageDays;
  provider?: string;
  model?: string;
};

export function usageHref({ days, provider, model }: UsageSelection) {
  const query = new URLSearchParams({ days: String(days) });
  if (provider) query.set("provider", provider);
  if (model) query.set("model", model);
  return `/usage?${query}`;
}
