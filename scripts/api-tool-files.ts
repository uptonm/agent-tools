import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { generate, type Previous } from "@agent-tools/api-tools/generate";
import { writeGenerated } from "../packages/catalog/generated-file";
import type { ApiConfig } from "../packages/internal/api";
import type { Tool } from "../packages/internal/tool";

export async function generateApiFiles(
  folder: string,
  service: string,
  handmade: readonly Tool[],
  mode: "build" | "review" | "update",
) {
  const {
    config,
    prepareSource,
  }: { config: ApiConfig; prepareSource?: (source: string) => string } =
    await import(join(folder, "config.ts"));
  const path = (name: string) => join(folder, `${name}.json`);
  const file = (name: string) => Bun.file(path(name));
  const saved = file("description");
  const previous: Previous | undefined = (await saved.exists())
    ? {
        description: await saved.json(),
        names: await file("names").json(),
        reviews: await file("reviews").json(),
      }
    : undefined;
  if (mode === "build" && !previous)
    throw new Error(
      `Review ${service}'s API first with bun run api-tools ${service}.`,
    );

  const local = file("openapi");
  const snapshot = Bun.file(join(folder, "source.json.gz"));
  let fetched: string[] | undefined;
  let sources: string[];
  if (await local.exists()) {
    sources = [await local.text()];
  } else if (mode !== "update" && (await snapshot.exists())) {
    sources = JSON.parse(gunzipSync(await snapshot.bytes()).toString("utf8"));
  } else {
    if (mode === "build" || (mode === "review" && previous))
      throw new Error(`Missing pinned source for ${service}.`);
    fetched = await Promise.all((config.urls ?? [config.url]).map(fetchSource));
    sources = fetched;
  }
  if (!sources.length)
    throw new Error(`Missing API description for ${service}.`);

  const result = generate(
    service,
    config,
    prepareSource ? sources.map(prepareSource) : sources,
    mode === "build"
      ? (previous?.description.date ?? "")
      : new Date().toISOString().slice(0, 10),
    { previous, update: mode === "update", handmade },
  );
  if (mode !== "build") {
    if (fetched)
      await Bun.write(
        snapshot,
        gzipSync(JSON.stringify(fetched), { level: 9 }),
      );
    await Bun.write(saved, `${JSON.stringify(result.description, null, 2)}\n`);
    await Bun.write(
      file("names"),
      `${JSON.stringify(Object.fromEntries(Object.entries(result.names).sort()), null, 2)}\n`,
    );
    await Bun.write(
      file("reviews"),
      `{\n${Object.entries(result.reviews)
        .map(
          ([key, review]) =>
            `  ${JSON.stringify(key)}: ${JSON.stringify(review)}`,
        )
        .join(",\n")}\n}\n`,
    );
  }
  await Promise.all([
    writeGenerated(
      path("calls"),
      `{\n  "leftOut": ${JSON.stringify(result.leftOut)},\n  "calls": [\n${result.calls.map((call) => `    ${JSON.stringify(call)}`).join(",\n")}\n  ]\n}\n`,
    ),
    writeGenerated(
      path("odd-reads"),
      `${JSON.stringify(result.oddReads, null, result.oddReads.length > 1 ? 2 : 0)}\n`,
    ),
  ]);
  return result;
}

async function fetchSource(url: string) {
  const address = new URL(url);
  if (address.protocol !== "https:" || address.username || address.password) {
    throw new Error("An API description needs a public HTTPS address.");
  }
  const response = await fetch(address, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok)
    throw new Error(`The description returned ${response.status}.`);
  return response.text();
}
