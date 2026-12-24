import { type ComponentProps, type ReactNode, useId } from "react";
import styles from "./field.module.css";
import { Icon } from "./icon";

interface Text {
  label: string;
  /** Where to find it, or what it does. */
  help?: ReactNode;
}

type Input = Omit<ComponentProps<"input">, "className" | "id">;

/** One line of text, or a password with `type="password"`. */
export function TextField({
  label,
  help,
  isOptional,
  error,
  ...input
}: Text &
  Input & {
    isOptional?: boolean;
    /** What's wrong with it. Takes the place of `help`. */
    error?: string | undefined;
  }) {
  const id = useId();
  return (
    <div className={styles.field}>
      <Label id={id} isOptional={isOptional}>
        {label}
      </Label>
      <input
        {...input}
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || help ? `${id}-help` : undefined}
        className={styles.box}
      />
      {error ? (
        <p id={`${id}-help`} role="alert" className={styles.error}>
          <Icon name="error" size={14} />
          {error}
        </p>
      ) : (
        <Help id={id}>{help}</Help>
      )}
    </div>
  );
}

/** One of a few. `children` are its options. */
export function SelectField({
  label,
  help,
  ...select
}: Text & Omit<ComponentProps<"select">, "className" | "id">) {
  const id = useId();
  return (
    <div className={styles.field}>
      <Label id={id}>{label}</Label>
      <div className={styles.selectBox}>
        <select
          {...select}
          id={id}
          aria-describedby={help ? `${id}-help` : undefined}
          className={styles.box}
        />
        <Icon name="chevron-down" />
      </div>
      <Help id={id}>{help}</Help>
    </div>
  );
}

/** On or off. Sends "yes" when it's on, and nothing when it's off. */
export function SwitchField({ label, help, ...input }: Text & Input) {
  const id = useId();
  return (
    <div className={styles.switch}>
      <input
        {...input}
        id={id}
        type="checkbox"
        value="yes"
        aria-describedby={help ? `${id}-help` : undefined}
      />
      <div className={styles.switchText}>
        <Label id={id}>{label}</Label>
        <Help id={id}>{help}</Help>
      </div>
    </div>
  );
}

function Label(props: {
  id: string;
  isOptional?: boolean | undefined;
  children: string;
}) {
  return (
    <label htmlFor={props.id} className={styles.label}>
      {props.children}
      {props.isOptional && <span className={styles.optional}> optional</span>}
    </label>
  );
}

function Help({ id, children }: { id: string; children: ReactNode }) {
  if (!children) return null;
  return (
    <p id={`${id}-help`} className={styles.help}>
      {children}
    </p>
  );
}
