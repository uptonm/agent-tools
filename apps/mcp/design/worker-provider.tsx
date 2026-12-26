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
  const key = driver.toLowerCase().replaceAll(/[-_]/g, "");
  const id = aliases.get(key) ?? key;
  return (
    providers.find((provider) => provider.id === id) ?? {
      id,
      name: driver,
      color: "text-muted",
    }
  );
}

export function ProviderMark({ provider }: { provider: Provider }) {
  return provider.mark ? (
    <BrandMark
      size={16}
      src={`/logos/providers/${provider.mark}.svg`}
      mono={provider.mono}
    />
  ) : (
    <Icon name="terminal" size={16} />
  );
}
