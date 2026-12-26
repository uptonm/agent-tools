import { BrandMark, Icon } from "@agent-tools/design-kit";
import { Name } from "../../../untrusted";
import styles from "./one.module.css";

const marks = {
  claude: "claudecode-color",
  claudeagent: "claudecode-color",
  claudecode: "claudecode-color",
  codex: "codex-color",
  cursor: "cursor",
  grok: "grok",
  grokbuild: "grok",
  opencode: "opencode",
  antigravity: "antigravity-color",
} as const;

function markFor(provider: string | undefined) {
  const key = provider
    ?.toLowerCase()
    .replace(/-workers$/, "")
    .replace(/[^a-z0-9]/g, "");
  return key && Object.hasOwn(marks, key)
    ? marks[key as keyof typeof marks]
    : undefined;
}

export function ProviderModel({
  name,
  modelId,
  provider,
}: {
  name: string;
  modelId?: string | undefined;
  provider?: string | undefined;
}) {
  const [instance, model] = (modelId ?? name).split("/", 2);
  const mark = markFor(provider) ?? markFor(model ? instance : undefined);
  return (
    <span className={styles.model}>
      {mark ? (
        <BrandMark
          src={`/logos/providers/${mark}.svg`}
          name={!provider ? instance : undefined}
          size={14}
          mono={!mark.endsWith("-color")}
        />
      ) : (
        <Icon name="bot" size={14} />
      )}
      <Name text={modelId ? name : (model ?? name)} />
    </span>
  );
}
