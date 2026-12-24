import type { Service, Values } from "@agent-tools/internal";
import { eq } from "drizzle-orm";
import { db } from "./client";
import { serverApps } from "./schema";
import { openValues, sealValues } from "./sealed-values";

/** Can't be a user's label: those start with a Clerk user ID, `user_...`. */
const labelOf = (service: Service) => `server/app/${service}`;

/** What identifies this server to a service. Undefined before the owner set it up. */
export async function readServerApp(
  service: Service,
): Promise<Values | undefined> {
  const [row] = await db()
    .select({ encryptedValues: serverApps.encryptedValues })
    .from(serverApps)
    .where(eq(serverApps.service, service));
  return row && openValues(labelOf(service), row.encryptedValues);
}

/** Replaces all of it at once, so an ID never ends up with another app's key. */
export async function saveServerApp(
  service: Service,
  app: Values,
): Promise<void> {
  const encryptedValues = sealValues(labelOf(service), app);
  await db()
    .insert(serverApps)
    .values({ service, encryptedValues })
    .onConflictDoUpdate({
      target: serverApps.service,
      set: { encryptedValues, updatedAt: new Date() },
    });
}

/** When each service's app was saved. */
export async function listServerApps(): Promise<Map<Service, Date>> {
  const rows = await db()
    .select({ service: serverApps.service, updatedAt: serverApps.updatedAt })
    .from(serverApps);
  return new Map(rows.map(({ service, updatedAt }) => [service, updatedAt]));
}
