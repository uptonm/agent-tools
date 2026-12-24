import { ListRow } from "@agent-tools/design-kit";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { canFind } from "../../../home-box/find";
import { ServiceTile } from "../../../services/service-tile";
import { search } from "../connectors/actions";
import { listEntries } from "../connectors/entries";

/** What the box can look for and isn't connected yet. What it finds is on the connector's page. */
export async function FindList({ userId }: { userId: string }) {
  const entries = await listEntries(userId);
  const missing = entries.filter(
    ({ connector, isConnected }) => !isConnected && canFind(connector),
  );
  if (missing.length === 0) return null;
  return (
    <TitledCard title="Find on your network" flush>
      {missing.map(({ connector: { service, label } }) => (
        <ListRow
          key={service}
          lead={<ServiceTile service={service} size={32} />}
          title={label}
          subtitle="Looks for up to 10 seconds"
          actions={
            <form action={search}>
              <input type="hidden" name="service" value={service} />
              <SubmitButton working="Looking…">
                Find
                <span className="ls-sr">{` ${label} on my network`}</span>
              </SubmitButton>
            </form>
          }
        />
      ))}
    </TitledCard>
  );
}
