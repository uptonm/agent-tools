import { randomBytes } from "node:crypto";

const PREFIX = "home-connection-";

type Thing = "token" | "application" | "tunnel" | "record";

/** What one run of the setup makes, and what is known of it so far. */
export interface Setup {
  /** Names everything the run makes. */
  readonly tag: string;
  readonly hostname: string;
  readonly accountId: string;
  readonly zoneId: string;
  /** Cloudflare's ID for each thing, from the moment it's made. All four are there once the run is done. */
  readonly ids: Partial<Record<Thing, string>>;
}

/** What the hosted app needs to reach the box, and the box to open the tunnel. Cloudflare shows the secrets once. */
export interface Keys {
  readonly accessId: string;
  readonly accessSecret: string;
  /** The day, as in 2027-12-24. */
  readonly accessExpiresOn: string | null;
  readonly tunnelToken: string;
}

/**
 * Random, so a name with it can only be ours. It's noted before the first thing
 * is made: whatever a run made right before it died, too early to note its ID,
 * can still be told from everything else.
 */
export const newTag = () => `${PREFIX}${randomBytes(8).toString("hex")}`;

/** The name of the service token, the application and the tunnel, and the comment on the DNS record. */
export const nameOf = (tag: string) =>
  tag.startsWith(PREFIX)
    ? `agent-tools-${tag}`
    : // From before it was called Home Connection. Those things keep their name.
      `agent-tools-home-box-${tag}`;
