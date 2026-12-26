import { join } from "node:path";
import { generateRegistry } from "./connector-registry";

const packages = join(import.meta.dir, "..", "packages");
const registrations = await generateRegistry(packages);
if (Bun.argv[2] !== "--registry-only") {
  const { generateApiFiles } = await import("./api-tool-files");
  const { connectors } = await import("@agent-tools/catalog");
  for (const { service, runsOn } of registrations) {
    const connector = connectors.find((entry) => entry.service === service);
    if (!connector || connector.runsOn !== runsOn)
      throw new Error(
        `The registration for ${service} must match its connector.`,
      );
    if (!connector.api) continue;
    try {
      await generateApiFiles(
        join(packages, service, "api"),
        service,
        connector.tools,
        "build",
      );
    } catch (error) {
      throw new Error(`Could not generate ${service}'s API tools.`, {
        cause: error,
      });
    }
  }
}
