import { hostname } from "node:os";
import { HOME_BOX_PORT } from "@agent-tools/internal";

/**
 * Everything Home Connection has on the machine it runs on. The way by hand in
 * docs/setup.md uses the same names, so `install` recognizes what it made.
 */

/** The user that `serve` runs as, and its folder, which holds its sign-in. */
export const USER = "agent-tools";
export const USER_FOLDER = "/var/lib/agent-tools";

export const CLI_FILE = "/usr/local/bin/agent-tools";

export const SERVICE = "agent-tools-serve";
export const UNIT_FILE = `/etc/systemd/system/${SERVICE}.service`;

/** What `install` made, for `uninstall`. Only root can write there. */
export const RECORD_FILE = "/etc/agent-tools/home-connection.json";

/** Cloudflare's own packages for Debian and Ubuntu: https://pkg.cloudflare.com */
export const CLOUDFLARE_HOST = "pkg.cloudflare.com";
export const CLOUDFLARE_KEYRING = "/usr/share/keyrings/cloudflare-main.gpg";
export const SOURCES_FOLDER = "/etc/apt/sources.list.d";
export const CLOUDFLARE_SOURCE = `${SOURCES_FOLDER}/cloudflared.list`;
export const CLOUDFLARE_SOURCE_TEXT = `deb [signed-by=${CLOUDFLARE_KEYRING}] https://${CLOUDFLARE_HOST}/cloudflared any main\n`;

export const PORT = HOME_BOX_PORT;

/** What `install` calls this machine in the hosted app. The user's own sign-in here has the bare name. */
export const machineName = () => `${hostname()} (Home Connection)`;

/** The page where the owner chooses the machine and its address. With an ID, that machine is chosen already. */
export function pageOf(app: string, machineId?: string): string {
  const page = new URL("/home-connection", app);
  if (machineId) page.searchParams.set("machine", machineId);
  return page.href;
}

/** The link to approve the sign-in with. That page then shows the way to the one above. */
export function leadingOn(link: string): string {
  const page = new URL(link);
  page.searchParams.set("for", "home-connection");
  return page.href;
}

/** How to run one of the commands, for a message. */
export const commandFor = (name: string) =>
  `agent-tools home-connection ${name}`;
