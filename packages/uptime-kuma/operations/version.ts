import { ToolError } from "@agent-tools/internal";

/** What the connector was written for, from the server's source at 1.23.17 and 2.5.13. */
const SUPPORTED = /^(1\.23|2\.\d+)\./;
const NAMES = "1.23 and 2.x";

export const isSupported = (version: string) => SUPPORTED.test(version);

export function refuseUnsupported(version: string): void {
  if (isSupported(version)) return;
  throw new ToolError(
    "upstream",
    `This is Uptime Kuma ${version}, and changes only work with ${NAMES}. Nothing was changed.`,
  );
}

export const untested = (version: string) =>
  new ToolError(
    "upstream",
    `This is Uptime Kuma ${version}, but this was written for ${NAMES}. To use it anyway, allow untested versions in its settings.`,
  );

/** Since 2.1 a page keeps its past incidents, and several can be up at once. */
export const keepsIncidents = (version: string) =>
  !/^(1\.|2\.0\.)/.test(version);
