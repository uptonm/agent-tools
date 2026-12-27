import { AgentIcon } from "../../../design/worker-provider";
import { count } from "../../../texts/hidden";
import styles from "./connected.module.css";
import type { ConnectorAgent } from "./usage";

export function AgentMark({
  model,
  address,
  decorative,
}: {
  decorative?: boolean;
  model?: string | null;
  address?: string | null;
}) {
  return (
    <span className={styles.mark} aria-hidden={decorative}>
      <AgentIcon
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
      {shown.map(({ id, returnsTo }) => (
        <AgentMark key={id} address={returnsTo} />
      ))}
      {agents.length > shown.length && (
        <span className={styles.moreMarks} aria-hidden="true">
          +{agents.length - shown.length}
        </span>
      )}
    </span>
  );
}
