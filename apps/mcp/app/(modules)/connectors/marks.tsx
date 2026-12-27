import { Icon } from "@agent-tools/design-kit";
import {
  ProviderMark,
  providerOf,
  taskModelProvider,
} from "../../../design/worker-provider";
import { count } from "../../../texts/hidden";
import styles from "./connected.module.css";
import type { ConnectorAgent } from "./usage";

const hosts: Readonly<Record<string, string>> = {
  "claude.ai": "claude",
  "accounts.anthropic.com": "claude",
  "chatgpt.com": "codex",
  "auth.openai.com": "codex",
  "grok.com": "grok",
  "cursor.com": "cursor",
};

function providerAt(address: string) {
  const url = URL.parse(address);
  const provider = url && hosts[url.hostname];
  return provider ? providerOf(provider) : undefined;
}

export function AgentMark({
  model,
  address,
}: {
  model?: string | null;
  address?: string | null;
}) {
  const provider = model
    ? taskModelProvider(model)
    : address
      ? providerAt(address)
      : undefined;
  return (
    <span className={styles.mark} aria-hidden="true">
      {provider ? (
        <ProviderMark provider={provider} />
      ) : (
        <Icon name={address ? "bot" : "terminal"} size={13} />
      )}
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
