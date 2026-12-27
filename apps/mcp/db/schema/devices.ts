import { boolean, index, integer, pgTable, text } from "drizzle-orm/pg-core";
import { time } from "./time";

/** Browsers that the owner turned notifications on in. */
export const devices = pgTable(
  "devices",
  {
    /** The hash of the address that its notifications go to. So a browser can tell which one it is. */
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    isOn: boolean("is_on").notNull().default(true),
    soundMuted: boolean("sound_muted").notNull().default(false),
    /** The address and the keys for it. Null once the browser gave them up. */
    encryptedSubscription: text("encrypted_subscription"),
    /** How many went there since the owner last looked. */
    unseen: integer("unseen").notNull().default(0),
    /** When the last one with a sound went there. Null once the owner looked: then the next one makes a sound. */
    soundedAt: time("sounded_at"),
    /** The same for messages from agents. Apart, so that none of them makes an approval silent. */
    messageSoundedAt: time("message_sounded_at"),
    /** The page that the last one opens, and when it was sent. */
    lastPath: text("last_path"),
    lastAt: time("last_at"),
    /** How many in a row didn't get there, and since when. */
    failures: integer("failures").notNull().default(0),
    failedSince: time("failed_since"),
    addedAt: time("added_at").notNull().defaultNow(),
  },
  (table) => [index().on(table.userId)],
);
