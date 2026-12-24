import { addressFields, type Connector } from "@agent-tools/internal";
import { type ReactNode, useId } from "react";
import { SWITCHES } from "../../../../connect/new-settings";
import { SwitchField, TextField } from "../../../../design/field";
import { SubmitButton } from "../../../../design/submit-button";
import { canFind } from "../../../../home-box/find";
import { search } from "../actions";
import { TRUSTED } from "../draft";
import { FieldInput, titleOf } from "./field-input";
import styles from "./fields-form.module.css";

const FOUND = {
  true: "Found on your home network.",
  false:
    "Found on your home network. Its certificate is self-signed, so nobody vouches for this device.",
};

/** One input for each field that the connector declares, and the home box may look for the address. */
export function FieldsForm({
  connector,
  action,
  values,
  savedAt,
  found,
  mayForget,
  children,
}: {
  connector: Connector;
  action: (form: FormData) => Promise<void>;
  /** What to fill in, by field. Never holds a secret. */
  values: Record<string, string>;
  /** When a secret was saved that can stay as it is. */
  savedAt?: Map<string, Date>;
  /** Whether a search found the address in `values`, and whether somebody vouches for its certificate. */
  found?: { isTrusted: boolean } | undefined;
  /** Whether to offer to forget the secrets of the old address. */
  mayForget?: boolean | undefined;
  /** The button that sends it. */
  children: ReactNode;
}) {
  const id = useId();
  const { service, fields } = connector;
  const [address] = canFind(connector) ? addressFields(fields) : [];
  const addressField = address === undefined ? undefined : fields[address];
  return (
    <div className={styles.fields}>
      {/* Belongs to the form below. Its own button is for another form, and a form can't be in a form. */}
      {address && addressField && (
        <TextField
          form={id}
          name={address}
          label={titleOf(addressField)}
          help={found ? FOUND[`${found.isTrusted}`] : addressField.help}
          defaultValue={values[address]}
          mono
          required
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          suffix={
            <form action={search}>
              <input type="hidden" name="service" value={service} />
              <SubmitButton
                variant="ghost"
                size="sm"
                icon="refresh"
                working="Looking…"
              >
                {found ? "Look again" : "Find it"}
                <span className="ls-sr"> on my network</span>
              </SubmitButton>
            </form>
          }
        />
      )}
      <form id={id} action={action} className={styles.fields}>
        <input type="hidden" name="service" value={service} />
        {found?.isTrusted && address && (
          <>
            <input type="hidden" name={TRUSTED} value={values[address]} />
            {/* Off, whatever was saved for another address. */}
            <input type="hidden" name={SWITCHES} value="acceptSelfSigned" />
          </>
        )}
        {Object.entries(fields)
          .filter(([name]) => name !== address)
          .filter(([name]) => name !== "acceptSelfSigned" || !found?.isTrusted)
          .map(([name, field]) => (
            <FieldInput
              key={name}
              name={name}
              field={field}
              value={values[name]}
              savedAt={savedAt?.get(name)}
            />
          ))}
        {mayForget && (
          <SwitchField
            name="forget"
            label="Forget what was saved for the old address"
            help="Only what you didn't enter again."
          />
        )}
        {children}
      </form>
    </div>
  );
}
