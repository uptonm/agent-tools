import { join } from "node:path";
import { generateRegistry } from "../packages/catalog/generate";
import { generateApiFiles } from "./api-tool-files";

const [service, ...options] = Bun.argv.slice(2);
const packages = join(import.meta.dir, "..", "packages");
await generateRegistry(packages);
const { connectors } = await import("@agent-tools/catalog");
const connector = connectors.find((each) => each.service === service);
if (!service || !connector || options.some((flag) => flag !== "--update")) {
  throw new Error("Use bun run api-tools <service> [--update].");
}

const result = await generateApiFiles(
  join(packages, service, "api"),
  service,
  connector.tools,
  options.includes("--update") ? "update" : "review",
);

function report(heading: string, lines: readonly string[]) {
  console.log(`${heading} (${lines.length})`);
  for (const line of lines) console.log(line);
}

const careful = new Map<string, number>();
for (const call of result.calls) {
  if (call.careful)
    careful.set(call.careful, (careful.get(call.careful) ?? 0) + 1);
}
console.log(
  `${service}: ${result.calls.length} tools, update ${result.description.update}\n`,
);
report("GET or HEAD treated as Writes", result.writeGets);
report("GET that stays a read with an unusual first word", result.oddReads);
report("POST treated as Reads", result.readPosts);
report("Makes a key", result.makesKeys);
report("Calls left out", result.omitted);
report("Reads that name a key", result.keyReads);
report(
  "Careful words",
  [...careful].sort().map(([words, count]) => `${words} — ${count}`),
);
report(
  "Added",
  result.added.map(({ name }) => name),
);
report(
  "Changed",
  result.changed.map(({ name }) => name),
);
report("Removed", result.removed);
