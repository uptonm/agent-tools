"use client";

import {
  Field,
  type FieldProps,
  PasswordField as KitPasswordField,
  TextField as KitTextField,
  Select,
  type SelectProps,
  Switch,
  type SwitchProps,
  type TextFieldProps,
} from "@agent-tools/design-kit";
import { useState } from "react";

// The kit's Field changes the control that it's given, which only works in the
// browser. So each control has its Field here, and a server page uses both as one.

type Text = Pick<FieldProps, "label" | "help" | "error" | "optional">;

export function TextField({
  label,
  help,
  error,
  optional,
  ...input
}: Text & TextFieldProps) {
  return (
    <Field label={label} help={help} error={error} optional={optional}>
      <KitTextField {...input} />
    </Field>
  );
}

/** A text that nobody else should see, unless its owner wants to check it. */
export function PasswordField({
  label,
  help,
  error,
  optional,
  ...input
}: Text & Omit<TextFieldProps, "type">) {
  return (
    <Field label={label} help={help} error={error} optional={optional}>
      <KitPasswordField {...input} />
    </Field>
  );
}

/** One of a few. The kit's Select doesn't send anything with a form, so a hidden input does. */
export function SelectField({
  label,
  help,
  name,
  options,
  defaultValue,
}: Pick<Text, "label" | "help"> &
  Pick<SelectProps, "options"> & { name: string; defaultValue: string }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <>
      <input type="hidden" name={name} value={value} />
      <Field label={label} help={help}>
        <Select options={options} value={value} onChange={setValue} />
      </Field>
    </>
  );
}

/** On or off. Sends "yes" when it's on, and nothing when it's off. */
export function SwitchField(props: Omit<SwitchProps, "end" | "value">) {
  return <Switch {...props} end value="yes" />;
}
