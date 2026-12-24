import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";

/** Cloudflare's real files, signed by their real key. Kept in a folder, because the VM can't reach the internet. */
const ORIGIN = "https://pkg.cloudflare.com";
const DIST = "cloudflared/dists/any";

async function fetchOnce(folder: string, path: string): Promise<string> {
  const file = join(folder, path);
  if (!(await Bun.file(file).exists())) {
    const response = await fetch(`${ORIGIN}/${path}`);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    await mkdir(dirname(file), { recursive: true });
    await Bun.write(file, response);
  }
  return file;
}

export async function mirrorCloudflare(folder: string, arch: string) {
  await fetchOnce(folder, `${DIST}/InRelease`);
  const list = await fetchOnce(folder, `${DIST}/main/binary-${arch}/Packages`);
  await fetchOnce(folder, `${DIST}/main/binary-${arch}/Packages.gz`);
  const name = (await Bun.file(list).text()).match(/^Filename: (.+)$/m)?.[1];
  await fetchOnce(folder, `cloudflared/${name}`);
  return folder;
}
