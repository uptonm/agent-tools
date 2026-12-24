import type { Connector } from "@agent-tools/internal";

interface Props {
  connector: Connector;
  /** Saved values that may be shown, by field. */
  settings: Record<string, string>;
  savedAt: Map<string, Date>;
  save(form: FormData): Promise<void>;
}

/** One input for each field the connector declares. */
export function ConnectorForm({ connector, settings, savedAt, save }: Props) {
  const { service, signIn } = connector;
  const fields = Object.entries(connector.fields).filter(
    ([key]) => key !== signIn?.field,
  );
  return (
    <form action={save}>
      <input type="hidden" name="service" value={service} />
      {fields.map(([key, { label, kind, required, help }]) => {
        const added = savedAt.get(key);
        const isSecret = kind === "secret";
        if (kind === "switch") {
          return (
            <p key={key}>
              <label>
                <input
                  type="checkbox"
                  name={key}
                  value="yes"
                  defaultChecked={settings[key] === "yes"}
                />{" "}
                {label}
              </label>{" "}
              <small>{help}</small>
            </p>
          );
        }
        return (
          <p key={key}>
            <label>
              {label}
              {required ? "" : " (optional)"}{" "}
              <input
                type={isSecret ? "password" : "text"}
                name={key}
                defaultValue={isSecret ? undefined : settings[key]}
                placeholder={isSecret && added ? "Leave empty to keep" : ""}
                required={required && !added}
                autoComplete="off"
              />
            </label>{" "}
            <small>
              {help}
              {added && ` Saved ${added.toISOString()}.`}
            </small>
          </p>
        );
      })}
      <button type="submit">Save</button>
    </form>
  );
}
