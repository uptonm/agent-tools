import { BrandMark, Icon } from "@agent-tools/design-kit";

export const providers = [
  {
    id: "claude",
    name: "Claude Code",
    mark: "claudecode-color",
    color: "orange",
  },
  { id: "codex", name: "Codex", mark: "codex-color", color: "info" },
  { id: "cursor", name: "Cursor", mark: "cursor", color: "violet", mono: true },
  {
    id: "grok",
    name: "Grok Build",
    mark: "grok-build",
    color: "teal",
    mono: true,
  },
  {
    id: "opencode",
    name: "OpenCode",
    mark: "opencode",
    color: "text-muted",
    mono: true,
  },
  {
    id: "antigravity",
    name: "Antigravity",
    mark: "antigravity-color",
    color: "accent",
  },
] as const;

export interface Provider {
  id: string;
  name: string;
  color: string;
  mark?: string;
  mono?: boolean;
}

const aliases = new Map([
  ["claudeagent", "claude"],
  ["claudecode", "claude"],
  ["grokbuild", "grok"],
  ["xai", "grok"],
]);

export function providerOf(driver: string): Provider {
  const key = driver
    .toLowerCase()
    .replace(/-workers$/, "")
    .replaceAll(/[-_]/g, "");
  const id = aliases.get(key) ?? key;
  return (
    providers.find((provider) => provider.id === id) ?? {
      id,
      name: driver,
      color: "text-muted",
    }
  );
}

const taskMarks: Partial<Record<string, Partial<Provider>>> = {
  claude: { name: "Claude", mark: "claude" },
  codex: { mark: "codex", color: "teal", mono: true },
  grok: { color: "violet" },
};

export function taskModelProvider(
  id: string,
  model?: { provider: string; providerDriver?: string | undefined },
): Provider {
  const instance = id.split("/", 1)[0] ?? id;
  const provider = providerOf(model?.providerDriver ?? instance);
  return {
    ...provider,
    name: provider.mark ? provider.name : (model?.provider ?? provider.name),
    ...taskMarks[provider.id],
  };
}

export const taskModelName = (id: string, name?: string) =>
  (name ?? id.slice(id.indexOf("/") + 1)).replace(/^Claude /, "");

export function ProviderMark({
  provider,
  named,
}: {
  provider: Provider;
  named?: boolean;
}) {
  return provider.mark ? (
    <BrandMark
      name={named ? provider.name : undefined}
      size={16}
      src={`/logos/providers/${provider.mark}.svg`}
      mono={provider.mono}
    />
  ) : (
    <Icon name="terminal" size={16} label={named ? provider.name : undefined} />
  );
}
