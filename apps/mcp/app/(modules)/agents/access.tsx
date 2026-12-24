import { ListRow } from "@agent-tools/design-kit";
import { type Connector, type Part, partsOf } from "@agent-tools/internal";
import { type ReactNode, useId } from "react";
import { Choice } from "../../../design/choice";
import { ServiceTile } from "../../../services/service-tile";
import { Address, Name } from "../../untrusted";
import styles from "./access.module.css";
import { choose } from "./actions";
import { type Agent, levelOf, levelsFor } from "./levels";

/** "Looks only". */
export const aboutLevel = (agent: Agent, part: Part) =>
  levelsFor(part).find(({ value }) => value === levelOf(agent, part))?.about;

/** What one agent may do with one connector, on the connector's page. Google has three levels, below the agent's name. */
export function Access({
  agent,
  connector,
  lead,
  title,
}: {
  agent: Agent;
  connector: Connector;
  lead: ReactNode;
  title: ReactNode;
}) {
  const parts = partsOf(connector);
  const [only] = parts;
  if (parts.length === 1 && only) {
    return (
      <LevelRow
        {...{ agent, connector, lead, title }}
        part={only}
        about={aboutLevel(agent, only)}
      />
    );
  }
  return (
    <div className={styles.parts}>
      <ListRow two lead={lead} title={title} />
      {parts.map((part) => (
        <LevelRow
          key={part.id}
          {...{ agent, connector, part }}
          title={part.label}
          about={aboutLevel(agent, part)}
        />
      ))}
    </div>
  );
}

/** One level, and the choice of another. */
export function LevelRow({
  agent,
  connector: { service },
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
              title: part.label,
              description: (
                <>
                  What <Name text={agent.name} /> at{" "}
                  <Address text={agent.returnsTo} /> may do with it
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
