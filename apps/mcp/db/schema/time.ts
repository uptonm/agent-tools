import { timestamp } from "drizzle-orm/pg-core";

/** Every time in the database knows its zone. */
export const time = (name: string) => timestamp(name, { withTimezone: true });
