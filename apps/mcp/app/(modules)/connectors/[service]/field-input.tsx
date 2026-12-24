import type { ConnectorField } from "@agent-tools/internal";
import { isSecret, SWITCHES } from "../../../../connect/new-settings";
import {
  PasswordField,
  SwitchField,
  TextField,
} from "../../../../design/field";
import { dayOf } from "../../../../server/time";

interface Props {
  name: string;
  field: ConnectorField;
  /** Never given for a secret. */
  value?: string | undefined;
  savedAt?: Date | undefined;
  /** For a code that somebody was just sent, or that an app shows. */
  isCode?: boolean;
}

/** One input for a value that a connector needs. */
export function FieldInput({ name, field, value, savedAt, isCode }: Props) {
  const { kind, required, help } = field;
  const label = titleOf(field);
  if (kind === "switch") {
    return (
      <>
        <input type="hidden" name={SWITCHES} value={name} />
        <SwitchField
          name={name}
          label={label}
          help={help}
          defaultChecked={value === "yes"}
        />
      </>
    );
  }
  const shared = {
    name,
    label,
    required: required && !savedAt,
    optional: !required,
    autoComplete: "off",
    autoCapitalize: "off",
    spellCheck: false,
  };
  if (isSecret(field)) {
    return (
      <PasswordField
        {...shared}
        help={savedAt ? `${help} Saved ${dayOf(savedAt)}.` : help}
        placeholder={savedAt ? "Leave empty to keep" : undefined}
      />
    );
  }
  return (
    <TextField
      {...shared}
      {...(isCode && { inputMode: "numeric", autoComplete: "one-time-code" })}
      help={help}
      defaultValue={value}
    />
  );
}

export const titleOf = ({ label }: ConnectorField) =>
  `${label.charAt(0).toUpperCase()}${label.slice(1)}`;
