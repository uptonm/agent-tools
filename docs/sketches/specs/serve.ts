import { join } from "node:path";

const here = import.meta.dir;
const designKit = join(here, "../../../packages/design-kit");
const kit = join(designKit, "built");
const sketch = join(designKit, "docs/sketches/specs");
const app = join(here, "../../../apps/mcp");

const build = await Bun.build({
  entrypoints: [join(here, "entry.jsx")],
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
});
const assets = new Map(
  build.outputs.map((output) => [`/${output.path.split("/").at(-1)}`, output]),
);

const page = `<!doctype html>
<html lang="en" data-theme="dark">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Specs sketch</title>
<link rel="stylesheet" href="/kit.css">
<link rel="stylesheet" href="/base.css">
<link rel="stylesheet" href="/entry.css">
<link rel="stylesheet" href="/sketch.css">
<div id="root"></div>
<script type="module" src="/entry.js"></script>
</html>`;

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(Bun.argv[2] ?? 4335),
  fetch(request) {
    const { pathname } = new URL(request.url);
    const asset = assets.get(pathname);
    if (asset) return new Response(asset);
    if (/^\/marks\/[a-z-]+\.svg$/.test(pathname)) {
      return new Response(Bun.file(join(sketch, pathname)));
    }
    if (pathname === "/kit.css")
      return new Response(Bun.file(join(kit, "kit.css")));
    if (pathname === "/base.css")
      return new Response(Bun.file(join(app, "design/base.css")));
    if (pathname === "/sketch.css")
      return new Response(Bun.file(join(sketch, "sketch.css")));
    if (/^\/fonts\/[\w.-]+$/.test(pathname))
      return new Response(Bun.file(join(kit, pathname)));
    if (pathname === "/")
      return new Response(page, { headers: { "content-type": "text/html" } });
    return new Response(null, { status: 404 });
  },
});
console.log(server.url.href);
