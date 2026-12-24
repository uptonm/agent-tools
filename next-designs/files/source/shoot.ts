/**
 * Takes the pictures: bun shoot.ts <chrome-headless-shell> [name, ...]
 * It fetches React and marked once from npm, and serves only this machine.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [chrome, ...only] = process.argv.slice(2);
if (!chrome) throw new Error("Say where the browser is.");
const here = import.meta.dir;
const kit = join(here, "../../../packages/design-kit/export");

/** Page, file name, width, height. */
const SHOTS: [string, string, number, number][] = [
  ["specs", "specs-1-list", 390, 844],
  ["specs", "specs-1-list-searching", 1280, 800],
  ["spec", "specs-2-read", 390, 844],
  ["spec", "specs-2-read", 1280, 800],
  ["suggestion", "specs-3-suggestion", 390, 990],
  ["suggestion", "specs-3-suggestion", 1280, 860],
  ["specs-empty", "specs-4-empty", 390, 844],
  ["changed", "specs-5-changed-in-repo", 390, 844],
  ["two", "specs-6-two-suggestions", 390, 844],
  ["artifacts", "artifacts-1-list", 390, 844],
  ["artifacts", "artifacts-1-list", 1280, 800],
  ["artifact", "artifacts-2-page", 390, 844],
  ["artifact", "artifacts-2-page", 1280, 800],
  ["versions", "artifacts-3-versions", 390, 844],
  ["artifacts-empty", "artifacts-4-empty", 390, 844],
  ["full", "artifacts-5-no-room", 390, 844],
  ["hostile", "artifacts-6-page-that-lies", 390, 844],
];

const LIBRARIES: Record<string, [string, string, string]> = {
  "/react.js": ["react", "18.3.1", "umd/react.production.min.js"],
  "/react-dom.js": ["react-dom", "18.3.1", "umd/react-dom.production.min.js"],
  "/marked.js": ["marked", "15.0.12", "marked.min.js"],
};
const libraries = new Map<string, string>();
for (const [path, [name, version, file]] of Object.entries(LIBRARIES)) {
  const archive = await fetch(`https://registry.npmjs.org/${name}/-/${name}-${version}.tgz`);
  const tar = Bun.spawn(["tar", "xz", "-O", `package/${file}`], { stdin: archive, stdout: "pipe" });
  libraries.set(path, await new Response(tar.stdout).text());
}

const samples: Record<string, string> = {};
for (const name of ["backups.md", "alerts.md", "dryer.html", "fake-sign-in.html"]) samples[name] = await Bun.file(join(here, "sample", name)).text();
const script = new Bun.Transpiler({ loader: "jsx", tsconfig: { compilerOptions: { jsx: "react", jsxFactory: "React.createElement", jsxFragmentFactory: "React.Fragment" } } }).transformSync(await Bun.file(join(here, "app.jsx")).text());
const html = `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/kit/tokens.css"><link rel="stylesheet" href="/kit/components/bundle.css"><link rel="stylesheet" href="/app.css">
<style>*{animation-duration:0s!important}</style><body style="margin:0"><div id="root"></div>
<script src="/react.js"></script><script src="/react-dom.js"></script><script src="/marked.js"></script><script src="/kit/components/bundle.js"></script>
<script>window.SAMPLES=${JSON.stringify(samples).replaceAll("<", "\\u003c")}</script><script type="module" src="/app.js"></script>`;

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/") return new Response(html, { headers: { "content-type": "text/html" } });
    if (pathname === "/app.js") return new Response(script, { headers: { "content-type": "text/javascript" } });
    if (pathname === "/mark.svg") return new Response(Bun.file(join(here, "../../../apps/mcp/public/mark.svg")));
    const library = libraries.get(pathname);
    if (library) return new Response(library, { headers: { "content-type": "text/javascript" } });
    if (pathname.startsWith("/kit/")) return new Response(Bun.file(join(kit, pathname.slice(5))));
    return new Response(Bun.file(join(here, pathname)));
  },
});

async function shoot([page, name, width, height]: (typeof SHOTS)[number]) {
  const profile = mkdtempSync(join(tmpdir(), "shot-"));
  const out = join(here, "../screens", `${name}-${width}.png`);
  const run = Bun.spawn([chrome!, "--no-sandbox", "--disable-gpu", "--hide-scrollbars", `--user-data-dir=${profile}`, "--force-device-scale-factor=2", `--window-size=${width},${height}`, "--virtual-time-budget=3000", `--screenshot=${out}`, `http://127.0.0.1:${server.port}/?p=${page}`], { stdout: "ignore", stderr: "pipe", timeout: 30_000 });
  const said = await new Response(run.stderr).text();
  const code = await run.exited;
  rmSync(profile, { recursive: true, force: true });
  const wrong = said.split("\n").filter((line) => /CONSOLE|rror/.test(line) && !/dbus/i.test(line));
  console.log(code === 0 ? "ok" : `exit ${code}`, `${name}-${width}`, ...wrong.slice(0, 3));
  return code === 0;
}

/** Three at a time stay well under 1.5 GB. */
const waiting = SHOTS.filter(([, name, width]) => !only.length || only.some((part) => `${name}-${width}`.includes(part)));
await Promise.all([1, 2, 3].map(async () => {
  // Chrome sometimes dies on a busy machine, so a picture gets three tries.
  for (let shot = waiting.shift(); shot; shot = waiting.shift()) (await shoot(shot)) || (await shoot(shot)) || (await shoot(shot));
}));
server.stop(true);
