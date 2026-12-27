import { Icon } from "@agent-tools/design-kit";
import {
  ProviderMark,
  taskModelProvider,
} from "../../../design/worker-provider";
import { Name } from "../../untrusted";
import { ReturnsTo } from "./returns-to";
import styles from "./roster.module.css";

/** Use the approved callback, never the self-chosen agent name, to pick a brand. */
function providerOf(returnsTo: string) {
  const url = URL.canParse(returnsTo) ? new URL(returnsTo) : undefined;
  if (url?.protocol !== "https:") return;
  const host = url.hostname;
  if (host === "claude.ai" || host.endsWith(".claude.ai")) return "claude";
  if (host === "chatgpt.com" || host.endsWith(".chatgpt.com")) return "codex";
  if (host === "grok.com" || host.endsWith(".grok.com")) return "grok";
}

export function IdentityMark({
  origin,
  model,
  owner,
  small,
}: {
  origin?: string | undefined;
  model?: string | undefined;
  owner?: boolean;
  small?: boolean;
}) {
  const driver = model ?? (origin && providerOf(origin));
  const provider = driver ? taskModelProvider(driver) : undefined;
  return (
    <span
      className={styles.mark}
      data-small={small || undefined}
      aria-hidden="true"
    >
      {owner ? (
        <Icon name="user" size={small ? 14 : 18} />
      ) : provider?.mark ? (
        <ProviderMark provider={provider} />
      ) : (
        <Icon name="compass" size={small ? 14 : 19} />
      )}
    </span>
  );
}

export function Identity({
  agent,
}: {
  agent: { name: string; returnsTo: string };
}) {
  return (
    <div className={styles.identity}>
      <IdentityMark origin={agent.returnsTo} />
      <div>
        <strong>
          <Name text={agent.name} isWhole />
        </strong>
        <ReturnsTo address={agent.returnsTo} isWhole />
      </div>
    </div>
  );
}
