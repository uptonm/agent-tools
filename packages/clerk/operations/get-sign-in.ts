import { ToolError } from "@agent-tools/internal";
import type { Clerk } from "../connect";

// Only machine-readable failure codes. Free text can include identifiers or codes sent by mail.
function reason(payload: Record<string, unknown>) {
  const error = payload.error;
  const code =
    typeof error === "object" && error && "code" in error
      ? error.code
      : undefined;
  return (
    [
      payload.error_code,
      payload.failure_reason,
      payload.reason,
      code,
      error,
    ].find(
      (value) => typeof value === "string" && /^[a-z][a-z_]{1,99}$/.test(value),
    ) ?? "Clerk gave no shareable reason"
  );
}
export async function getSignIn({ client }: Clerk, id: string, after?: string) {
  const query = new URLSearchParams({ limit: "25" });
  if (after) query.set("starting_after", after);
  const { data, cursor } = await client.events(id, query);
  const steps = [];
  for (const event of data) {
    if (event.group_id !== id)
      throw new ToolError("upstream", "Clerk returned another flow.");
    const step = { time: event.event_time, step: event.type };
    if (!/\.(failed|rejected)$/.test(event.type)) {
      steps.push(step);
      continue;
    }
    const detail = await client.detail(`${event.event_time}:${event.id}`);
    if (
      detail.group_id !== id ||
      detail.id !== event.id ||
      detail.type !== event.type
    )
      throw new ToolError("upstream", "Clerk returned another event.");
    steps.push({ ...step, reason: reason(detail.payload) });
  }
  return {
    environment: "Development",
    id,
    steps,
    cursor,
    scope:
      "Only this page of retained events. Unknown means the search was partial.",
  };
}
