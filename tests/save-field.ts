import { seal } from "@agent-tools/internal";
import type { Pool } from "pg";
import { OWNER } from "./fake-clerk";
import type { LocalStack } from "./local-stack";

/** Saves a field as the app does, without a page. A page asks the service how it's doing. */
export async function saveField(
  database: Pool,
  { env }: LocalStack,
  [service, field, value]: [service: string, field: string, value: string],
) {
  const key = Buffer.from(env.KEY_ENCRYPTION_KEY, "base64");
  await database.query(
    "insert into connector_fields (user_id, service, field, encrypted_value) values ($1, $2, $3, $4)",
    [OWNER, service, field, seal(key, `${OWNER}/${service}/${field}`, value)],
  );
}
