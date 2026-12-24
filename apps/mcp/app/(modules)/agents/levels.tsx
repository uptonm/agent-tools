import { connectors } from "@agent-tools/catalog";
import type { Connector, Service } from "@agent-tools/internal";
import type { Level, Levels } from "../../../may-call";

const LEVELS: Record<Level, string> = {
  off: "Off: can't use it",
  read: "Read: looks only",
  ask: "Ask me: asks before any change",
  allow: "Allow: looks and changes",
};

/** What the form says about each service. Throws for anything it doesn't offer. */
export function readLevels(form: FormData): [Service, Level][] {
  return connectors
    .filter(({ service }) => form.has(service))
    .map(({ service }) => {
      const level = String(form.get(service));
      if (!Object.hasOwn(LEVELS, level)) {
        throw new Error(`${level} is not a level.`);
      }
      return [service, level as Level];
    });
}

interface Props {
  agentId: string;
  levels: Levels;
  offered: readonly Connector[];
  connected: readonly Connector[];
  save(form: FormData): Promise<void>;
}

/** What one agent may do with each service. */
export function LevelsForm({
  agentId,
  levels,
  offered,
  connected,
  save,
}: Props) {
  return (
    <form action={save}>
      <input type="hidden" name="id" value={agentId} />
      {offered.map(({ service, label }) => (
        <p key={service}>
          <label>
            {label}{" "}
            <select name={service} defaultValue={levels.get(service) ?? "off"}>
              {Object.entries(LEVELS).map(([level, text]) => (
                <option key={level} value={level}>
                  {text}
                </option>
              ))}
            </select>
          </label>{" "}
          {!connected.some((each) => each.service === service) && (
            <small>Not connected</small>
          )}
        </p>
      ))}
      <button type="submit">Save</button>
    </form>
  );
}
