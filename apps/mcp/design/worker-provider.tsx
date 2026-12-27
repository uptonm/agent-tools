import { BrandMark, Icon } from "@agent-tools/design-kit";

export const providers = [
  {
    id: "claude",
    name: "Claude Code",
    mark: "claude",
    color: "orange",
  },
  { id: "codex", name: "Codex", mark: "codex", mono: true, color: "info" },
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

// A remote agent can choose any display name. Only use its approved HTTPS
// callback for branding. Muse is a remote client, not a usage provider.
const muse: Provider = {
  id: "muse",
  name: "Muse",
  mark: "muse",
  color: "text-muted",
};
const callbacks = new Map([
  ["agent.meta.ai", muse],
  ["claude.ai", providerOf("claude")],
  ["accounts.anthropic.com", providerOf("claude")],
  ["chatgpt.com", providerOf("codex")],
  ["auth.openai.com", providerOf("codex")],
  ["grok.com", providerOf("grok")],
  ["cursor.com", providerOf("cursor")],
]);

export function agentProvider(origin?: string | null, model?: string | null) {
  if (model) return taskModelProvider(model);
  const url = origin ? URL.parse(origin) : null;
  if (url?.protocol !== "https:") return;
  return callbacks.get(
    url.hostname.endsWith(".claude.ai") ? "claude.ai" : url.hostname,
  );
}

export function AgentIcon({
  origin,
  model,
  fallback = "bot",
}: {
  origin?: string | null | undefined;
  model?: string | null | undefined;
  fallback?: "bot" | "compass" | "terminal" | "activity";
}) {
  const provider = agentProvider(origin, model);
  return provider?.mark ? (
    <ProviderMark provider={provider} named />
  ) : (
    <Icon name={fallback} size={16} />
  );
}

export function taskModelProvider(
  id: string,
  model?: { provider: string; providerDriver?: string | undefined },
): Provider {
  const instance = id.split("/", 1)[0] ?? id;
  const provider = providerOf(model?.providerDriver ?? instance);
  return {
    ...provider,
    name: provider.mark ? provider.name : (model?.provider ?? provider.name),
    ...(provider.id === "claude" && { name: "Claude" }),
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
  if (provider.mark === "muse")
    return <span className="own-muse" role="img" aria-label={provider.name} />;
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
