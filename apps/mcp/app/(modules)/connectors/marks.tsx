import type { ConnectorAgent } from "../../../connectors/usage";
import { count } from "../../../texts/hidden";
import { AgentPortrait } from "../../agent-place";
import styles from "./connected.module.css";

export function AgentMark({
  model,
  name,
  picture,
  address,
  decorative,
}: {
  decorative?: boolean;
  name?: string | null | undefined;
  picture?: string | null | undefined;
  model?: string | null;
  address?: string | null;
}) {
  return (
    <span className={styles.mark} aria-hidden={decorative}>
      <AgentPortrait
        name={name}
        picture={picture}
        decorative={decorative ?? false}
        origin={address}
        model={model}
        fallback={address ? "bot" : "terminal"}
      />
    </span>
  );
}

export function AgentMarks({ agents }: { agents: readonly ConnectorAgent[] }) {
  const shown = agents.slice(0, 6);
  return agents.length === 0 ? null : (
    <span className={styles.marks}>
      <span className="ls-sr">{count(agents.length, "agent")}</span>
      {shown.map(({ id, name, picture, returnsTo }) => (
        <AgentMark key={id} name={name} picture={picture} address={returnsTo} />
      ))}
      {agents.length > shown.length && (
        <span className={styles.moreMarks} aria-hidden="true">
          +{agents.length - shown.length}
        </span>
      )}
    </span>
  );
}
