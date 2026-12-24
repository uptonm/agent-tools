import { join } from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { migrationUrl } from "../server/settings";

const db = drizzle(migrationUrl());
await migrate(db, {
  migrationsFolder: join(import.meta.dirname, "migrations"),
});
await db.$client.end();
console.log("Migrations applied.");
