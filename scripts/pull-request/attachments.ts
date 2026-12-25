import { mkdir, rename } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { ATTACHMENT } from "./blocks";
import { REPO } from "./repo";
import { CACHE } from "./versions";

/**
 * Puts pictures on GitHub as attachments, as its own page does when somebody
 * drops one into a text. Only those get an address that also works where nobody
 * is signed in to GitHub, such as in its app or in a mail. In a private repo,
 * only those who can open it get that address.
 *
 * This is the request that `gh pr edit --attach` makes. That one can't be used
 * itself: it only puts addresses into Markdown, and not into the tables here.
 */

const UPLOADS = "https://uploads.github.com/user-attachments/assets";

const TYPES: Record<string, string> = {
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

/** GitHub takes no larger one. */
const MOST = 10_000_000;

/** GitHub asks for a second between requests that make something. */
const PAUSE = 1_000;
/** How often it may say "later" for one file, and how long to wait when it doesn't say. */
const TRIES = 5;
const WAIT = 60;

async function gh(...argv: string[]) {
  const child = Bun.spawn(["gh", "api", ...argv], {
    cwd: REPO,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [out, error, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { ok: code === 0, out, error: error.trim() };
}

let id: Promise<string> | undefined;
async function findRepo() {
  const { ok, out, error } = await gh("repos/{owner}/{repo}", "--jq", ".id");
  if (!ok) throw new Error(`gh api: ${error}`);
  return out.trim();
}

const typeOf = (path: string) => TYPES[extname(path).toLowerCase()];

/** Throws when GitHub wouldn't take a file. */
function checkFile(path: string) {
  const name = basename(path);
  if (!typeOf(path))
    throw new Error(`${name}: GitHub doesn't show such a file.`);
  if (Bun.file(path).size > MOST) {
    throw new Error(`${name} has more than the 10 MB that GitHub takes.`);
  }
}

/** Sends one file, and returns its address. */
async function send(path: string): Promise<string> {
  const name = basename(path);
  id ??= findRepo();
  const query = new URLSearchParams({
    ...{ name, content_type: typeOf(path) ?? "", repository_id: await id },
  });
  for (let tried = 1; ; tried++) {
    const { ok, out, error } = await gh(
      ...["--method", "POST", `${UPLOADS}?${query}`, "--input", path],
      ...["--header", "Content-Type: application/octet-stream", "--include"],
    );
    const [head = "", body = ""] = out.split(/\r?\n\r?\n/, 2);
    if (ok) {
      const { url } = JSON.parse(body);
      if (ATTACHMENT.test(url)) return url;
      throw new Error(`GitHub took ${name}, but gave it no address: ${body}`);
    }
    // Only this says for sure that the file isn't there. After anything else, somebody has to look.
    const later = /^HTTP\/\S+ (429|403) /.test(head) && /rate limit/i.test(out);
    if (!later || tried === TRIES) {
      throw new Error(
        `GitHub didn't take ${name}: ${error}\nRun this again to go on. What's there already stays, and isn't sent again.`,
      );
    }
    const [, seconds] = head.match(/^retry-after: (\d+)/im) ?? [];
    await Bun.sleep(Number(seconds ?? WAIT) * 1_000);
  }
}

/**
 * Returns each file's address. One goes up after the other, and never twice,
 * because nobody can remove one again: its address is kept here by what's in it.
 */
export async function attach(
  paths: readonly string[],
): Promise<Map<string, string>> {
  // All of them first, and not after half of them are up.
  for (const path of paths) checkFile(path);
  const folder = join(CACHE, "attachments");
  await mkdir(folder, { recursive: true });
  const addresses = new Map<string, string>();
  let last = 0;
  for (const path of paths) {
    const bytes = await Bun.file(path).bytes();
    const kept = join(folder, Bun.SHA256.hash(bytes, "hex"));
    const known = Bun.file(kept);
    if (!(await known.exists())) {
      await Bun.sleep(Math.max(0, last + PAUSE - Date.now()));
      const address = await send(path);
      last = Date.now();
      // At once, and whole or not at all.
      await Bun.write(`${kept}.${process.pid}`, address);
      await rename(`${kept}.${process.pid}`, kept);
    }
    addresses.set(path, (await known.text()).trim());
  }
  return addresses;
}
