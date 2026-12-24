import { Icon, ListRow, StatusIndicator } from "@agent-tools/design-kit";
import { TitledCard } from "../../../design/titled-card";
import { ServiceTile } from "../../../services/service-tile";
import { check } from "../connectors/check";
import { pathOf } from "../connectors/draft";
import { listEntries } from "../connectors/entries";

/** Every local connector that the user has set up, and what it says through the box. */
export async function askAll(userId: string) {
  const entries = await listEntries(userId);
  const answers = await Promise.all(
    entries
      .filter(
        (each) => each.isConnected && each.connector.runsOn === "home-box",
      )
      .map(async ({ connector, hasSaved }) => ({
        connector,
        hasSaved,
        result: await check(connector, userId),
      })),
  );
  // One that needs no settings only counts when it's there.
  return answers.filter(({ result, hasSaved }) => result.ok || hasSaved);
}

/** That it's online, and how many connectors go through it. */
export async function Online({ userId }: { userId: string }) {
  const { length } = await askAll(userId);
  const users =
    length === 0
      ? "no connectors use it yet"
      : length === 1
        ? "1 connector uses it"
        : `${length} connectors use it`;
  return <StatusIndicator tone="success">{`Online, ${users}`}</StatusIndicator>;
}

/** The ones that don't work, and why. Their pages have the rest. */
export async function NotAnswering({ userId }: { userId: string }) {
  const answers = await askAll(userId);
  const failed = answers.flatMap(({ connector, result }) =>
    result.ok ? [] : [{ connector, message: result.error.message }],
  );
  if (failed.length === 0) return null;
  return (
    <TitledCard title="Not answering" flush>
      {failed.map(({ connector: { service, label }, message }) => (
        <ListRow
          key={service}
          href={pathOf(service)}
          lead={<ServiceTile service={service} size={32} />}
          title={label}
          subtitle={message}
          trail={<Icon name="chevron-right" size={14} color="text-muted" />}
        />
      ))}
    </TitledCard>
  );
}
