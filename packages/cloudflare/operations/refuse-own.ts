import { refuse } from "@agent-tools/internal";

/** Refuses to change something that Agent Tools can't work without. */
export const refuseOwn = (host: string, what: string) =>
  refuse(
    `Agent Tools itself needs ${host}, and ${what}. If you mean to, do it in Cloudflare's dashboard.`,
  );
