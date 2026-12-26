import { rename, rm } from "node:fs/promises";

/** Leave matching files alone and publish changes atomically for concurrent builds. */
export async function writeGenerated(path: string, contents: string) {
  const file = Bun.file(path);
  if ((await file.exists()) && (await file.text()) === contents) return;
  const temporary = `${path}.${crypto.randomUUID()}.tmp`;
  try {
    await Bun.write(temporary, contents);
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}
