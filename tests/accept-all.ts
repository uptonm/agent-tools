import type { Pool } from "pg";

/** As if the owner had looked at every file that a repo has, and accepted it. */
export const acceptAll = (database: Pool) =>
  database.query(
    "update repo_texts set approved_blob = blob, encrypted_approved = null where blob is not null",
  );
