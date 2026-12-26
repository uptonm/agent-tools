import { join } from "node:path";
import { generateRegistry } from "../packages/catalog/generate";
import { generateApiFiles } from "./api-tool-files";

const packages = join(import.meta.dir, "..", "packages");
const registrations = await generateRegistry(packages);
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
