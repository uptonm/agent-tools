import {
  addressFields,
  type Connector,
  type Values,
} from "@agent-tools/internal";
import { findConnector } from "../calls/check-connector";
import { pick, settingsOf } from "./saved";

/** The key of another service on the same device, which may work for this one too. */
export interface SharedKey {
  /** The other service. */
  readonly label: string;
  readonly address: string;
  /** Whether this one is connected already, and only gets the key on top. */
  readonly isExtra: boolean;
  /** Everything to connect with. Holds the key, so it stays on the server. */
  readonly values: Values;
}

const originOf = (address: string) =>
  URL.canParse(address) ? new URL(address).origin : address;

/** Undefined when there's none, when this one has a key already, or when it's at another address. */
export async function findSharedKey(
  userId: string,
  connector: Connector,
): Promise<SharedKey | undefined> {
  const { keyPage, fields } = connector;
  const other = findConnector(keyPage?.sameAs);
  if (!keyPage || !other) return undefined;
  const [ours, theirs] = await Promise.all([
    settingsOf(userId, connector),
    settingsOf(userId, other),
  ]);
  const { bringsBack } = keyPage;
  if (bringsBack.some((name) => ours[name] || !theirs[name])) return undefined;
  const [name = ""] = addressFields(fields);
  const [theirName = ""] = addressFields(other.fields);
  const address = theirs[theirName];
  if (!address) return undefined;
  const at = ours[name];
  if (at && originOf(at) !== originOf(address)) return undefined;
  const place = { [name]: address, ...pick(theirs, ["acceptSelfSigned"]) };
  return {
    label: other.label,
    address,
    isExtra: at !== undefined,
    values: { ...(at ? ours : place), ...pick(theirs, bringsBack) },
  };
}
