import {
  ProviderMark,
  taskModelProvider,
} from "../../../design/worker-provider";
import { Name } from "../../untrusted";
import styles from "./page.module.css";

const PROVIDERS = new Map([
  ["app/claude", "claude"],
  ["app/claude-code", "claude"],
  ["app/codex", "codex"],
  ["app/grok-build", "grok"],
]);

/** GitHub identifies app logins separately. Display names and model names don't identify providers. */
export function CommitAuthor({ by }: { by: string }) {
  const provider = PROVIDERS.get(by.toLowerCase());
  return (
    <span className={styles.author}>
      {provider && (
        <ProviderMark provider={taskModelProvider(provider)} named />
      )}
      <Name text={by.replace(/^app\//, "")} />
    </span>
  );
}
