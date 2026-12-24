"use client";

import {
  Field,
  type FieldProps,
  Icon,
  PasswordField as KitPasswordField,
  TextArea as KitTextArea,
  TextField as KitTextField,
  Switch,
  type SwitchProps,
  type TextAreaProps,
  type TextFieldProps,
} from "@agent-tools/design-kit";
import type { ComponentProps } from "react";
import styles from "./field.module.css";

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

/** For a sentence or more. */
export function TextAreaField({
  label,
  help,
  error,
  optional,
  ...input
}: Text & TextAreaProps) {
  return (
    <Field label={label} help={help} error={error} optional={optional}>
      <KitTextArea {...input} />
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

type Choice = Pick<ComponentProps<"select">, "name" | "defaultValue"> & {
  options: { value: string; label: string }[];
};

/** One of a few. Looks like the kit's Select, which opens nothing without a script and sends nothing with a form. */
export function SelectField({
  label,
  help,
  ...choice
}: Pick<Text, "label" | "help"> & Choice) {
  return (
    <Field label={label} help={help}>
      <Select {...choice} />
    </Field>
  );
}

/** `Field` adds what ties it to its label and help. */
function Select({
  options,
  invalid: _,
  ...select
}: Choice & { invalid?: boolean }) {
  return (
    <span className={`ls-field-box ls-select-btn ${styles.select}`}>
      <select {...select}>
        {options.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <span className={styles.arrow}>
        <Icon name="chevron-down" size={14} />
      </span>
    </span>
  );
}

/** On or off. Sends "yes" when it's on, and nothing when it's off. */
export function SwitchField(props: Omit<SwitchProps, "end" | "value">) {
  return <Switch {...props} end value="yes" />;
}
