import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { type CatalogTool, catalogSchema } from "@agent-tools/internal";
import { getCatalog } from "./hosted-app";
import { agentMachineTool } from "./machine-tools";
import { readLogin, type SavedLogin } from "./saved-login";

const FILE = join(homedir(), ".cache", "agent-tools", "tools.json");

/** The hosted app's tools, as they are now. Keeps a copy for completing commands. */
export async function fetchCatalog(login: SavedLogin): Promise<CatalogTool[]> {
  const tools = await getCatalog(login);
  // Only completion misses it.
  await mkdir(dirname(FILE), { recursive: true })
    .then(() =>
      writeFile(
        FILE,
        JSON.stringify({
          tools: tools.filter(({ name }) => !agentMachineTool(name)),
        }),
      ),
    )
    .catch(() => {});
  return tools;
}

/**
 * The tools as they were at the last command, because nobody waits for the
 * network after pressing tab. Fetched the first time, if this machine is signed in.
 */
export async function recentCatalog(service?: string): Promise<CatalogTool[]> {
  // An agent without a sign-in of its own completes nothing, like a machine that's signed out.
  const login = await readLogin().catch(() => undefined);
  if (!login) return [];
  if (service === "graphite" || service === "tts") {
    return fetchCatalog(login).catch(() => []);
  }
  try {
    return catalogSchema
      .parse(JSON.parse(await readFile(FILE, "utf8")))
      .tools.filter(({ name }) => !agentMachineTool(name));
  } catch {
    return fetchCatalog(login);
  }
}
