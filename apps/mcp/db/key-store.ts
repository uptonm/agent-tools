import type { KeyStore, Service } from "@agent-tools/internal";
import { and, eq } from "drizzle-orm";
import { settings } from "../settings";
import { db } from "./client";
import { decrypt, encrypt } from "./encryption";
import { connectorFields } from "./schema";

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
        return [field, decrypt(key, label, encryptedValue)];
      }),
    );
  },
};

/** Adds or replaces a value. Not on KeyStore, so tools can't call it. */
export async function saveField(
  userId: string,
  service: Service,
  field: string,
  value: string,
): Promise<void> {
  const encryptedValue = encrypt(
    settings().KEY_ENCRYPTION_KEY,
    labelOf(userId, service, field),
    value,
  );
  await db()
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

export async function removeField(
  userId: string,
  service: Service,
  field: string,
): Promise<void> {
  await db()
    .delete(connectorFields)
    .where(
      and(
        eq(connectorFields.userId, userId),
        eq(connectorFields.service, service),
        eq(connectorFields.field, field),
      ),
    );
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
