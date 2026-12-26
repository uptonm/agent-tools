/**
 * New: a model, after the logo of the provider that serves it, not of the lab
 * that made it. The logos are the ones T3 Code has for its providers
 * (harnesses/t3-code-LICENSE.txt).
 */
import antigravity from "./harnesses/antigravity.svg" with { type: "text" };
import claude from "./harnesses/claude.svg" with { type: "text" };
import codex from "./harnesses/codex.svg" with { type: "text" };
import grokBuild from "./harnesses/grok-build.svg" with { type: "text" };

const LOGOS: Record<string, string> = Object.fromEntries(
  Object.entries({
    Claude: claude,
    Codex: codex,
    "Grok Build": grokBuild,
    Antigravity: antigravity,
  }).map(([name, svg]) => [
    name,
    `data:image/svg+xml,${encodeURIComponent(svg as unknown as string)}`,
  ]),
);

/** For a model that the made-up data names without saying who serves it. */
const usualProvider = (model: string) =>
  [
    ["Claude", "Claude"],
    ["GPT", "Codex"],
    ["Grok", "Grok Build"],
    ["Gemini", "Antigravity"],
  ].find(([start]) => model.startsWith(start ?? ""))?.[1];

/** Its words say the provider too, for whoever can't see the logo. */
export const Logo = ({ provider }: { provider: string }) => (
  <img className="q-logo" src={LOGOS[provider]} alt={provider} title={provider} />
);

/** "Claude Opus 5.6" is "Opus 5.6" here: its logo says who serves it. */
export const bare = (model: string) => model.replace(/^Claude /, "");

/** `model` may go on, as in "Claude Haiku 5.5, low". */
export function Model({
  model,
  provider = usualProvider(model),
}: {
  model: string;
  provider?: string;
}) {
  if (!provider) return model;
  return (
    <span className="q-made">
      <Logo provider={provider} />
      {bare(model)}
    </span>
  );
}
