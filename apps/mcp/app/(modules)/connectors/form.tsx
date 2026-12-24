import type { Connector } from "@agent-tools/internal";
import { save } from "./actions";
import type { Draft } from "./draft";
import { FieldInput } from "./field-input";

interface Props {
  connector: Connector;
  /** Saved values that may be shown, by field. */
  settings: Record<string, string>;
  savedAt: Map<string, Date>;
  /** What the user entered last, when that wasn't saved. */
  draft: Draft | undefined;
}

/** One input for each field the connector declares. */
export function ConnectorForm(props: Props) {
  const { connector, settings, savedAt, draft } = props;
  const { service, fields } = connector;
  // What was entered for an address that a search found stays with that address.
  const values = draft?.mayForget
    ? { ...settings, ...draft.entered }
    : settings;
  return (
    <form action={save}>
      <input type="hidden" name="service" value={service} />
      {Object.entries(fields).map(([name, field]) => (
        <FieldInput
          key={name}
          name={name}
          field={field}
          value={values[name]}
          savedAt={savedAt.get(name)}
        />
      ))}
      {draft?.mayForget && (
        <p>
          <label>
            <input type="checkbox" name="forget" value="yes" /> forget what was
            saved for the old address
          </label>{" "}
          <small>Only what you didn't enter again.</small>
        </p>
      )}
      <button type="submit">Save</button>
    </form>
  );
}
