import { ListRow } from "@agent-tools/design-kit";
import { type Connector, type Part, partsOf } from "@agent-tools/internal";
import { type ReactNode, useId } from "react";
import { Choice } from "../../../design/choice";
import { ServiceTile } from "../../../services/service-tile";
import { Untrusted } from "../../untrusted";
import styles from "./access.module.css";
import { choose } from "./actions";
import { type Agent, levelOf, levelsFor } from "./levels";

/** "Looks only". */
export const aboutLevel = (agent: Agent, part: Part) =>
  levelsFor(part).find(({ value }) => value === levelOf(agent, part))?.about;

/**
 * What one agent may do with one connector: a level, or one for each of its
 * parts. On the agent's page that's about the connector, and on the connector's
 * page about the agent.
 */
export function Access({
  agent,
  connector,
  lead,
  title,
  about,
}: {
  agent: Agent;
  connector: Connector;
  lead: ReactNode;
  title: ReactNode;
  /** What to say below a level, and without a part, below the title above several. */
  about(part?: Part): ReactNode;
}) {
  const parts = partsOf(connector);
  const [only] = parts;
  if (parts.length === 1 && only) {
    return (
      <LevelRow
        {...{ agent, connector, lead, title }}
        part={only}
        about={about(only)}
      />
    );
  }
  return (
    <div className={styles.parts}>
      <ListRow two lead={lead} title={title} subtitle={about()} />
      {parts.map((part) => (
        <LevelRow
          key={part.id}
          {...{ agent, connector, part }}
          title={part.label}
          about={about(part)}
        />
      ))}
    </div>
  );
}

function LevelRow({
  agent,
  connector: { service, label },
  part,
  lead,
  title,
  about,
}: {
  agent: Agent;
  connector: Connector;
  part: Part;
  lead?: ReactNode;
  title: ReactNode;
  about: ReactNode;
}) {
  const id = useId();
  return (
    <form action={choose}>
      <input type="hidden" name="id" value={agent.id} />
      <ListRow
        lead={lead}
        title={<span id={id}>{title}</span>}
        subtitle={about}
        trail={
          <Choice
            name={part.id}
            labelledBy={id}
            options={levelsFor(part)}
            chosen={levelOf(agent, part)}
            sheet={{
              title: part.id === service ? label : `${label}: ${part.label}`,
              description: (
                <>
                  What <Untrusted text={agent.name} /> may do with it
                </>
              ),
              lead: <ServiceTile service={service} size={40} />,
            }}
          />
        }
      />
    </form>
  );
}
