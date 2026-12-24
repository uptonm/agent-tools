import { connectors } from "@agent-tools/catalog";
import { listConnectedTo } from "../db/connections";
import { note } from "../server/note";
import { readSignIn } from "./oauth-tokens";

/** Longer than the home box takes for it. */
const PATIENCE_MS = 25_000;

/** Renews the sign-ins that would end when nobody uses them for some days, each only once it's due. */
export async function renewSignIns(): Promise<void> {
  const renewable = connectors.filter(
    ({ connection }) =>
      connection?.kind === "password" && connection.refresh !== undefined,
  );
  for (const connector of renewable) {
    const { service } = connector;
    for (const userId of await listConnectedTo(service)) {
      await note(
        `the renewed sign-in for ${service}`,
        async () => {
          // Anyone may start this, so many at once must not wait for each other.
          await readSignIn(userId, connector, { skipLocked: true });
        },
        { patienceMs: PATIENCE_MS },
      );
    }
  }
}
