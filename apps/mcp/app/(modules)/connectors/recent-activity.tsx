import { Card, Icon, TextLink } from "@agent-tools/design-kit";
import type { listCalls } from "../../../db/activity";
import { agoAfter } from "../../../server/time";
import { titleOf } from "../../../services/words";
import styles from "./connected.module.css";
import type { Listed } from "./health-strip";
import { AgentMark } from "./marks";
import { prefixOf } from "./usage";

export function RecentActivity({
  rows,
  calls,
}: {
  rows: readonly Listed[];
  calls: Awaited<ReturnType<typeof listCalls>>;
}) {
  const recent = calls
    .flatMap((call) => {
      const row = rows.find(({ connector }) =>
        call.tool.startsWith(prefixOf(connector)),
      );
      if (!row) return [];
      return [{ row, call }];
    })
    .slice(0, 4);
  return (
    <section aria-labelledby="connector-activity">
      <Card flush>
        <header className={styles.heading}>
          <h2 id="connector-activity">Recent connector activity</h2>
          <TextLink href="/activity" tone="quiet">
            View activity <Icon name="chevron-right" size={12} />
          </TextLink>
        </header>
        {recent.length > 0 ? (
          <ol className={styles.activity}>
            {recent.map(({ row, call }) => {
              const { label, service } = row.connector;
              const missing = row.missing.filter(({ tools }) =>
                tools.includes(call.tool),
              );
              const code = call.errorCode;
              const needsGrant =
                missing.length > 0 &&
                (code === "missing_key" || code === "unauthorized");
              const status = !code
                ? "Succeeded"
                : code === "home_box_offline"
                  ? "Home Connection offline"
                  : needsGrant
                    ? `${missing.map(({ label }) => label).join(", ")} permission missing`
                    : code === "approval_required"
                      ? "Approval requested"
                      : code === "confirmation_required"
                        ? "Confirmation requested"
                        : code === "unfinished"
                          ? "In progress or interrupted"
                          : "Failed";
              const tone =
                code === "home_box_offline"
                  ? "warning"
                  : [
                        null,
                        "approval_required",
                        "confirmation_required",
                      ].includes(code)
                    ? undefined
                    : "danger";
              return (
                <li key={call.id} data-tone={tone}>
                  <TextLink href={`/activity/${call.id}`}>
                    <AgentMark
                      model={call.model}
                      address={call.agentReturnsTo}
                    />
                    {label}
                  </TextLink>
                  <span>
                    {row.usage.names.get(call.tool)?.title ??
                      titleOf(service, call.tool)}
                  </span>
                  <span className={styles.activityState}>{status}</span>
                  <time dateTime={call.createdAt.toISOString()}>
                    {agoAfter(call.createdAt)}
                  </time>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className={styles.empty}>No connector calls recorded yet.</p>
        )}
      </Card>
    </section>
  );
}
