import type { Connector } from "@agent-tools/internal";
import { addressFields } from "@agent-tools/internal";
import { SWITCHES } from "../../../connect/new-settings";
import { save, search, signInAt } from "./actions";
import type { Draft } from "./draft";
import { FieldInput } from "./field-input";

interface Props {
  connector: Connector;
  /** Saved values that may be shown, by field. */
  settings: Record<string, string>;
  draft: Draft | undefined;
}

/** Looks for a service on the home network, and offers what it found. */
export function Find({ connector, settings, draft }: Props) {
  const { service, label, fields, connection } = connector;
  const [addressField = ""] = addressFields(fields);
  // With a Connect button, that does the rest.
  const canSignIn = !connection;
  const { found = [], entered = {} } = draft ?? {};
  return (
    <>
      <form action={search}>
        <input type="hidden" name="service" value={service} />
        <button type="submit">{`Find ${label} on my network`}</button>{" "}
        <small>
          The machine at home looks on its own network, for up to 10 seconds. It
          sends no password.
        </small>
      </form>
      {found.map(({ address, isTrusted }) => (
        <form key={address} action={canSignIn ? signInAt : save}>
          <p>
            Found at <strong>{address}</strong>.
            {!isTrusted &&
              " Its certificate is self-signed, so nobody vouches for this device."}
          </p>
          <input type="hidden" name="service" value={service} />
          <input type="hidden" name={addressField} value={address} />
          {!canSignIn && isTrusted && (
            // Off, whatever was saved for another address.
            <input type="hidden" name={SWITCHES} value="acceptSelfSigned" />
          )}
          {Object.entries(fields)
            .filter(([name]) => name !== addressField)
            .filter(([name]) => name !== "acceptSelfSigned" || !isTrusted)
            .map(([name, field]) => (
              <FieldInput
                key={name}
                name={name}
                field={field}
                value={
                  entered[addressField] === address
                    ? entered[name]
                    : name === "acceptSelfSigned"
                      ? undefined
                      : settings[name]
                }
              />
            ))}
          <button type="submit">
            {canSignIn ? "Sign in and save" : `Use ${address}`}
          </button>
        </form>
      ))}
    </>
  );
}
