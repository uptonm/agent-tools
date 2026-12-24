import { readKeys } from "./keys";

/**
 * Whether the two settings for notifications belong together. The deploy runs
 * it first, because with a wrong pair, notifications would stop and no page
 * would say so. Prints the names of settings, and never a value.
 */
try {
  console.log(
    readKeys()
      ? "Notifications: right."
      : "Notifications: not set, so this site sends none.",
  );
} catch (error) {
  console.log(`Notifications: WRONG. ${(error as Error).message}`);
  console.error(
    "Correct these settings, or remove both. README.md says how to make a pair.",
  );
  process.exit(1);
}
