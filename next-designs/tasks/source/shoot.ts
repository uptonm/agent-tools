// Takes the pictures in ../screens from app.jsx. See README.md for how to run it.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const here = import.meta.dir;
const repo = join(here, "../../..");
const kit = join(repo, "packages/design-kit/export");
const cache = join(here, ".cache");
const out = join(here, "../screens");
const chrome = process.env.CHROME ?? `${process.env.HOME}/.t3/tools/chrome-headless-shell/linux64/158.0.8127.88/chrome-headless-shell`;

// name, page, extra query, height at 390 px, height at 1280 px (0: no desktop picture)
const SHOTS: [string, string, string, number, number][] = [
  ["tasks", "tasks", "", 844, 800],
  ["tasks-needs-you", "tasks", "s=needs", 844, 0],
  ["tasks-empty", "tasks", "s=empty", 844, 0],
  ["tasks-stuck", "tasks", "s=stuck", 1010, 1010],
  ["tasks-no-linear", "tasks", "s=away", 844, 0],
  ["tasks-new", "new", "", 844, 0],
  ["epic", "epic", "", 960, 860],
  ["epic-proposed", "epic", "s=proposed", 1000, 0],
  ["epic-grown", "epic", "s=grown", 1210, 0],
  ["task", "task", "", 1090, 900],
  ["task-nobody", "task", "s=nobody", 960, 0],
  ["task-failed", "task", "s=failed", 1190, 0],
  ["approvals", "approvals", "", 844, 0],
  ["gate", "gate", "", 930, 1010],
  ["gate-failed", "gate", "s=failed", 844, 0],
  ["gate-not-yet", "gate", "s=notyet", 844, 0],
];

async function react(name: string) {
  const file = Bun.file(join(cache, `${name}.js`));
  if (!(await file.exists())) {
    await mkdir(cache, { recursive: true });
    const answer = await fetch(`https://unpkg.com/${name}@18.3.1/umd/${name}.production.min.js`);
    if (!answer.ok) throw new Error(`Couldn't get ${name}: ${answer.status}`);
    await Bun.write(file, await answer.text());
  }
  return file;
}

const jsx = new Bun.Transpiler({ loader: "jsx", tsconfig: { compilerOptions: { jsx: "react" } } });

const server = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  async fetch(request) {
    const path = decodeURIComponent(new URL(request.url).pathname);
    if (path.includes("..")) return new Response("No", { status: 400 });
    if (path === "/") return new Response(Bun.file(join(here, "index.html")));
    if (path === "/app.css") return new Response(Bun.file(join(here, "app.css")));
    if (path === "/app.js") return new Response(jsx.transformSync(await Bun.file(join(here, "app.jsx")).text()), { headers: { "content-type": "text/javascript" } });
    if (path === "/react.js" || path === "/react-dom.js") return new Response(await react(path.slice(1, -3)));
    if (path.startsWith("/kit/")) return new Response(Bun.file(join(kit, path.slice(5))));
    if (path.startsWith("/logos/")) return new Response(Bun.file(join(repo, "apps/mcp/public/logos", path.slice(7))));
    if (path === "/mark.svg") return new Response(Bun.file(join(repo, "apps/mcp/public/mark.svg")));
    return new Response("Not found", { status: 404 });
  },
});

const only = process.argv.slice(2);
if (only[0] === "--serve") {
  console.log(`http://127.0.0.1:${server.port}/?p=tasks`);
  await new Promise(() => {});
}

await mkdir(out, { recursive: true });
for (const [name, page, query, phone, desktop] of SHOTS) {
  if (only.length && !only.includes(name)) continue;
  for (const [width, height] of [[390, phone], [1280, desktop]]) {
    if (!height) continue;
    const file = join(out, `${name}-${width}.png`);
    const run = Bun.spawn([chrome, "--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2", `--window-size=${width},${height}`, "--virtual-time-budget=4000", `--screenshot=${file}`, `http://127.0.0.1:${server.port}/?p=${page}&${query}`], { stdout: "ignore", stderr: "pipe" });
    if ((await run.exited) !== 0) throw new Error(`${name} at ${width}: ${await new Response(run.stderr).text()}`);
    console.log(`${name}-${width}.png`, Bun.file(file).size);
  }
}
server.stop(true);
