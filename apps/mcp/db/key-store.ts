import {
  type KeyStore,
  type Service,
  seal,
  ToolError,
  unseal,
  type Values,
} from "@agent-tools/internal";
import { and, eq, sql } from "drizzle-orm";
import { settings } from "../server/settings";
import { db } from "./client";
import { connectorFields } from "./schema/connections";

/** `apiKey` has no field in its label: keys from before there were fields were saved so. */
const labelOf = (userId: string, service: Service, field: string) =>
  field === "apiKey" ? `${userId}/${service}` : `${userId}/${service}/${field}`;

/** What the user saved, in Neon, encrypted with a key that Neon never sees. */
export const neonKeyStore: KeyStore = {
  async read(userId, service) {
    const rows = await db()
      .select()
      .from(connectorFields)
      .where(
        and(
          eq(connectorFields.userId, userId),
          eq(connectorFields.service, service),
        ),
      );
    return Object.fromEntries(
      rows.map(({ field, encryptedValue }) => {
        const label = labelOf(userId, service, field);
        const key = settings().KEY_ENCRYPTION_KEY;
        return [field, unseal(key, label, encryptedValue)];
      }),
    );
  },
};

/** What to save for each field. Undefined removes it. */
export type Changes = Readonly<Record<string, string | undefined>>;

/**
 * Changes a user's fields for one service, all at once: whoever reads them
 * gets the old ones or the new ones, and never a mix. So a password can't be
 * read together with an address it wasn't saved for. `decide` gets what is
 * saved, with an empty text for a value that can't be read any more. When it
 * throws, nothing changes. Not on KeyStore, so tools can't call it.
 */
export async function changeFields(
  userId: string,
  service: Service,
  decide: (saved: Values) => Changes,
): Promise<void> {
  const key = settings().KEY_ENCRYPTION_KEY;
  const rowsOf = and(
    eq(connectorFields.userId, userId),
    eq(connectorFields.service, service),
  );
  await db().transaction(async (transaction) => {
    // Two at once would each decide without the other. Rows that don't exist yet can't be locked.
    const lock = `connector_fields/${userId}/${service}`;
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`,
    );
    const rows = await transaction.select().from(connectorFields).where(rowsOf);
    const saved = rows.map(({ field, encryptedValue }) => {
      try {
        const label = labelOf(userId, service, field);
        return [field, unseal(key, label, encryptedValue)];
      } catch {
        return [field, ""];
      }
    });
    const changes = Object.entries(decide(Object.fromEntries(saved)));
    for (const [field, value] of changes) {
      if (value === undefined) {
        await transaction
          .delete(connectorFields)
          .where(and(rowsOf, eq(connectorFields.field, field)));
        continue;
      }
      const label = labelOf(userId, service, field);
      const encryptedValue = seal(key, label, value);
      await transaction
        .insert(connectorFields)
        .values({ userId, service, field, encryptedValue })
        .onConflictDoUpdate({
          target: [
            connectorFields.userId,
            connectorFields.service,
            connectorFields.field,
          ],
          set: { encryptedValue, updatedAt: new Date() },
        });
    }
  });
}

export function listSavedFields(userId: string) {
  return db()
    .select({
      service: connectorFields.service,
      field: connectorFields.field,
      updatedAt: connectorFields.updatedAt,
    })
    .from(connectorFields)
    .where(eq(connectorFields.userId, userId));
}

/** No user-supplied field name or value can reach the settings writer. */
export function setKumaVersionReads(userId: string, enabled: boolean) {
  return changeFields(userId, "uptime-kuma", (saved) => {
    if (!saved.address)
      throw new ToolError("missing_key", "Set up Uptime Kuma first.");
    return { allowUntestedVersion: enabled ? "yes" : undefined };
  });
}
