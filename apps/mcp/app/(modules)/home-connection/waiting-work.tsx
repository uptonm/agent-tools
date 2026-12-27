import { ListRow } from "@agent-tools/design-kit";
import { findShownTool } from "../../../calls/run-tool";
import { listWaitingCallNames } from "../../../db/approvals";
import { TitledCard } from "../../../design/titled-card";
import { agoAfter } from "../../../server/time";
import { ServiceTile } from "../../../services/service-tile";
import { titleOf } from "../../../services/words";
import { isOwn } from "../../../toolboxes";
import styles from "./overview.module.css";

export async function readWaitingWork(userId: string) {
  const calls = await listWaitingCallNames(userId);
  const found = await Promise.all(
    calls.map(async ({ tool, service, ...call }) => {
      const definition = await findShownTool(tool);
      if (!definition || isOwn(definition.toolbox)) return undefined;
      if (definition.toolbox.service !== service) return undefined;
      if (
        definition.toolbox.runsOn !== "home-box" &&
        !definition.tool.readsOnHomeConnection
      ) {
        return undefined;
      }
      return {
        ...call,
        service: definition.toolbox.service,
        title: definition.tool.title ?? titleOf(service, tool),
      };
    }),
  );
  return found.filter((call) => call !== undefined);
}

export function WaitingWork({
  work,
}: {
  work: Awaited<ReturnType<typeof readWaitingWork>>;
}) {
  return (
    <TitledCard
      title="Work waiting for Home Connection"
      actions={<span className={styles.tally}>{work.length} waiting</span>}
      flush
    >
      {work.length === 0 && (
        <p className={styles.empty}>No local requests are waiting.</p>
      )}
      {work.map(({ id, service, title, createdAt }) => (
        <div key={id}>
          <ListRow
            href={`/approvals/${id}`}
            lead={<ServiceTile service={service} size={24} />}
            title={title}
            subtitle={`Requested ${agoAfter(createdAt)}`}
            trail={<span className={styles.muted}>Awaiting approval</span>}
          />
        </div>
      ))}
    </TitledCard>
  );
}
