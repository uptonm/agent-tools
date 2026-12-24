import {
  addressFields,
  type Connector,
  type ConnectorField,
  type Values,
} from "@agent-tools/internal";
import type { Changes } from "../db/key-store";

/** What a form says about a connector's fields. */

/** Forms name each switch in here, because a browser leaves out one that's off. */
export const SWITCHES = "switches";

/** The fields that were on the form. Empty text for one that was left empty. */
export function readForm({ fields }: Connector, form: FormData): Values {
  const switches = form.getAll(SWITCHES);
  return Object.fromEntries(
    Object.keys(fields)
      .filter((name) => form.has(name) || switches.includes(name))
      .map((name) => [name, String(form.get(name) ?? "").trim()]),
  );
}

export const isSecret = (field: ConnectorField | undefined) =>
  field?.kind === "secret";

/** The secrets that were saved for the old address and weren't entered again. */
function secretsLeftBehind(
  { fields, connection }: Connector,
  saved: Values,
  entered: Values,
): string[] {
  const hasMoved = addressFields(fields).some(
    (name) => name in entered && entered[name] !== (saved[name] ?? ""),
  );
  if (!hasMoved) return [];
  const secrets = Object.keys(fields).filter((name) => isSecret(fields[name]));
  return [...secrets, ...(connection?.oldFields ?? [])].filter(
    (name) => name in saved && !entered[name],
  );
}

/** Thrown when saving would send a saved secret to another address. */
export class SecretsLeftBehind extends Error {
  constructor(readonly names: readonly string[]) {
    super("Secrets were saved for another address.");
  }
}

/**
 * What to change, given what is saved. A secret never comes along to a new
 * address: the user enters it again, or has it forgotten.
 */
export function changesFor(
  connector: Connector,
  saved: Values,
  entered: Values,
  mayForget: boolean,
): Changes {
  const leftBehind = secretsLeftBehind(connector, saved, entered);
  if (leftBehind.length > 0 && !mayForget) {
    throw new SecretsLeftBehind(leftBehind);
  }
  const { fields } = connector;
  return Object.fromEntries([
    ...Object.entries(entered)
      // The page never shows a secret, so an empty one means "keep it".
      .filter(([name, value]) => value || !isSecret(fields[name]))
      .map(([name, value]) => [name, value || undefined]),
    ...leftBehind.map((name) => [name, undefined]),
  ]);
}

/** Replaces everything that was saved for this connector's fields. */
export const replaceWith = ({ fields }: Connector, entered: Values): Changes =>
  Object.fromEntries(
    Object.keys(fields).map((name) => [name, entered[name] || undefined]),
  );

/** What may go back to the page after a try that didn't work. */
export const withoutSecrets = (
  { fields }: Connector,
  entered: Values,
): Values =>
  Object.fromEntries(
    Object.entries(entered).filter(([name]) => !isSecret(fields[name])),
  );
