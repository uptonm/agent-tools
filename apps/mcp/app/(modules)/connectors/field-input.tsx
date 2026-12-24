import type { ConnectorField } from "@agent-tools/internal";
import { isSecret, SWITCHES } from "../../../connect/new-settings";

interface Props {
  name: string;
  field: ConnectorField;
  /** Never given for a secret. */
  value?: string | undefined;
  savedAt?: Date | undefined;
}

/** One input for a value that a connector needs. */
export function FieldInput({ name, field, value, savedAt }: Props) {
  const { label, kind, required, help } = field;
  if (kind === "switch") {
    return (
      <p>
        <input type="hidden" name={SWITCHES} value={name} />
        <label>
          <input
            type="checkbox"
            name={name}
            value="yes"
            defaultChecked={value === "yes"}
          />{" "}
          {label}
        </label>{" "}
        <small>{help}</small>
      </p>
    );
  }
  return (
    <p>
      <label>
        {label}
        {required ? "" : " (optional)"}{" "}
        <input
          type={isSecret(field) ? "password" : "text"}
          name={name}
          defaultValue={isSecret(field) ? undefined : value}
          placeholder={isSecret(field) && savedAt ? "Leave empty to keep" : ""}
          required={required && !savedAt}
          autoComplete="off"
        />
      </label>{" "}
      <small>
        {help}
        {savedAt && ` Saved ${savedAt.toISOString()}.`}
      </small>
    </p>
  );
}
