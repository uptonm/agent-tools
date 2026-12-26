import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { generate, type Previous } from "@agent-tools/api-tools/generate";
import { connectors } from "@agent-tools/catalog";
import type { ApiConfig } from "../packages/internal/api";

const [service, ...options] = Bun.argv.slice(2);
const connector = connectors.find((each) => each.service === service);
if (!service || !connector || options.some((flag) => flag !== "--update")) {
  throw new Error("Use bun run api-tools <service> [--update].");
}

// The configuration lives beside the generated files so the first run can create them.
const folder = join(import.meta.dir, "..", "packages", service, "api");
const {
  config,
  prepareSource,
}: {
  config: ApiConfig;
  prepareSource?: (source: string) => string;
} = await import(join(folder, "config.ts"));
const addresses = (config.urls ?? [config.url]).map((url) => {
  const address = new URL(url);
  if (address.protocol !== "https:" || address.username || address.password) {
    throw new Error("An API description needs a public HTTPS address.");
  }
  return address;
});
// Some APIs publish only prose or source code. These use our checked-in
// OpenAPI description, with config.url recording its public provenance.
const local = Bun.file(join(folder, "openapi.json"));
const sources = (await local.exists())
  ? [await local.text()]
  : await Promise.all(
      addresses.map(async (address) => {
        const response = await fetch(address, {
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok)
          throw new Error(`The description returned ${response.status}.`);
        return response.text();
      }),
    );
const prepared = prepareSource ? sources.map(prepareSource) : sources;
const source = prepared.length === 1 ? prepared[0] : prepared;
if (!source) throw new Error("An API description is missing.");

const file = (name: string) => Bun.file(join(folder, `${name}.json`));
const savedCalls = (await file("calls").exists())
  ? await file("calls").json()
  : undefined;
const previous: Previous | undefined = (await file("description").exists())
  ? {
      description: await file("description").json(),
      names: await file("names").json(),
      calls: Array.isArray(savedCalls) ? savedCalls : savedCalls.calls,
    }
  : undefined;
const date = new Date().toISOString().slice(0, 10);
const result = generate(service, config, source, date, {
  previous,
  update: options.includes("--update"),
  handmade: connector.tools,
});
await mkdir(folder, { recursive: true });
await Bun.write(
  file("calls"),
  `{\n  "leftOut": ${JSON.stringify(result.leftOut)},\n  "calls": [\n${result.calls.map((call) => `    ${JSON.stringify(call)}`).join(",\n")}\n  ]\n}\n`,
);
await Bun.write(
  file("names"),
  `${JSON.stringify(Object.fromEntries(Object.entries(result.names).sort()), null, 2)}\n`,
);
await Bun.write(
  file("description"),
  `${JSON.stringify(result.description, null, 2)}\n`,
);
await Bun.write(
  join(folder, "odd-reads.json"),
  `${JSON.stringify(result.oddReads, null, result.oddReads.length > 1 ? 2 : 0)}\n`,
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
