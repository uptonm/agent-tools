import { dirname, join } from "node:path";

/**
 * Makes the links between Postgres's own files, as its install script would.
 * Bun skips that, and a start makes them only where it may write.
 *
 * It has a file of its own, because `embedded-postgres` takes over Ctrl+C in
 * every program that loads it.
 */
export async function linkPostgres(): Promise<void> {
  const from = dirname(Bun.resolveSync("embedded-postgres", import.meta.dir));
  const programs = `@embedded-postgres/${process.platform}-${process.arch}`;
  const { hydrateSymlinks } = await import(
    join(Bun.resolveSync(programs, from), "../../scripts/hydrate-symlinks.js")
  );
  await hydrateSymlinks();
}
