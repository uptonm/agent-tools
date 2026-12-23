import { type KeyStore, type Service, ToolError } from "@agent-tools/internal";
import { and, eq } from "drizzle-orm";
import { settings } from "../settings";
import { db } from "./client";
import { decrypt, encrypt } from "./encryption";
import { connectorKeys } from "./schema";

const labelOf = (userId: string, service: Service) => `${userId}/${service}`;

/** Connector keys in Neon, encrypted with a key that Neon never sees. */
export const neonKeyStore: KeyStore = {
  async get(userId, service) {
    const [row] = await db()
      .select({ encryptedKey: connectorKeys.encryptedKey })
      .from(connectorKeys)
      .where(
        and(
          eq(connectorKeys.userId, userId),
          eq(connectorKeys.service, service),
        ),
      );
    if (!row) {
      throw new ToolError(
        "missing_key",
        `No ${service} key yet. Add it on the Connectors page.`,
      );
    }
    return decrypt(
      settings().KEY_ENCRYPTION_KEY,
      labelOf(userId, service),
      row.encryptedKey,
    );
  },
};

/** Adds or replaces a key. Not on KeyStore, so tools can't call it. */
export async function saveKey(
  userId: string,
  service: Service,
  secret: string,
): Promise<void> {
  const encryptedKey = encrypt(
    settings().KEY_ENCRYPTION_KEY,
    labelOf(userId, service),
    secret,
  );
  await db()
    .insert(connectorKeys)
    .values({ userId, service, encryptedKey })
    .onConflictDoUpdate({
      target: [connectorKeys.userId, connectorKeys.service],
      set: { encryptedKey, updatedAt: new Date() },
    });
}

export function listKeys(userId: string) {
  return db()
    .select({
      service: connectorKeys.service,
      updatedAt: connectorKeys.updatedAt,
    })
    .from(connectorKeys)
    .where(eq(connectorKeys.userId, userId));
}
