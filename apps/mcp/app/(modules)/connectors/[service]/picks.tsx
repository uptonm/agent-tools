import { InlineAlert, SkeletonRows } from "@agent-tools/design-kit";
import type { Connector, InstalledApp, Pickable } from "@agent-tools/internal";
import { Suspense } from "react";
import { listOn, listPickable } from "../../../../connect/picks";
import { TitledCard } from "../../../../design/titled-card";
import { attempt } from "../../../../server/attempt";
import { flipPick } from "./pick-actions";
import { PicksList } from "./picks-list";
import { readUses } from "./used-by";

interface Props {
  readonly connector: Connector;
  readonly connection: InstalledApp;
  readonly userId: string;
}

/** What Agent Tools gets to at this service, with a switch for each. The service has to say what there is, so the rest of the page doesn't wait for this. */
export function Picks(props: Props) {
  const { picks } = props.connection;
  if (!picks) return null;
  const title = `${picks.noun.charAt(0).toUpperCase()}${picks.noun.slice(1)}s`;
  return (
    <Suspense
      fallback={
        <TitledCard title={title}>
          <SkeletonRows rows={8} />
        </TitledCard>
      }
    >
      <Switches {...props} title={title} noun={picks.noun} />
    </Suspense>
  );
}

async function Switches({
  connector,
  connection,
  userId,
  title,
  noun,
}: Props & { title: string; noun: string }) {
  const { service, label } = connector;
  let all: readonly Pickable[] = [];
  const [on, listed, usesOf] = await Promise.all([
    listOn(userId, connector),
    attempt(async () => {
      all = await listPickable(userId, connector);
    }, `The list of ${noun}s`),
    readUses(userId, service),
  ]);
  const isOn = new Set(on.map(({ id }) => id));
  const shown = new Set(all.map(({ id }) => id));
  const lost = on.filter(({ id }) => !shown.has(id));
  const rows = [
    // What the service doesn't show can still be switched off.
    ...lost.map(({ id, name }) => ({ id, name, marks: [], isLost: listed.ok })),
    ...all.map((each) => ({ ...each, isLost: false })),
  ].map(({ isLost, ...row }) => {
    const use = usesOf(row.id, row.name);
    const why = `${label} doesn't show it to Agent Tools any more.`;
    return {
      ...{ ...row, isOn: isOn.has(row.id) },
      whileOn: isLost
        ? [why, use?.whileOn].filter(Boolean).join(" ")
        : use?.whileOn,
      whileOff: use?.whileOff,
    };
  });
  const many = on.length === 0 ? "None on" : `${on.length} on`;
  return (
    <TitledCard
      title={title}
      actions={
        <span className="ls-help">
          {listed.ok && on.length > 0
            ? `${on.length} of ${rows.length} on`
            : many}
        </span>
      }
    >
      {!listed.ok && (
        <InlineAlert
          tone="warning"
          title={`${label}'s list can't be read right now`}
        >
          {`${listed.error.message} You can only turn off what's on. Open this page again in a minute.`}
        </InlineAlert>
      )}
      <PicksList
        label={label}
        noun={noun}
        rows={rows}
        managePage={connection.managePage}
        flip={flipPick.bind(null, service)}
      />
    </TitledCard>
  );
}
