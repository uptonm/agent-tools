import { join } from "node:path";

const designKit = join(import.meta.dir, "../../../packages/design-kit");
const kit = join(designKit, "built");
const sketch = join(designKit, "docs/sketches/notifications");
const app = join(import.meta.dir, "../../../apps/mcp");
const files: Record<string, string> = {
  "/kit.css": join(kit, "kit.css"),
  "/base.css": join(app, "design/base.css"),
  "/mark.svg": join(app, "public/mark.svg"),
  "/sketch.css": join(sketch, "sketch.css"),
  "/providers/muse.png": join(sketch, "providers/muse.png"),
  "/providers/claudeAgent.svg": join(sketch, "providers/claudeAgent.svg"),
  "/providers/codex.png": join(sketch, "providers/codex.png"),
};

const build = await Bun.build({
  entrypoints: [join(import.meta.dir, "entry.jsx")],
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
});
const bundle = build.outputs[0];
if (!bundle) throw new Error("The Notifications sketch did not build.");

const html = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Notifications · Agent Tools</title>
<link rel="stylesheet" href="/kit.css">
<link rel="stylesheet" href="/base.css">
<link rel="stylesheet" href="/sketch.css">
</head>
<body>
<div id="root"></div>
<script type="module" src="/sketch.js"></script>
</body>
</html>`;

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(Bun.argv[2] ?? 4358),
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/sketch.js") {
      return new Response(bundle, {
        headers: { "content-type": "text/javascript" },
      });
    }
    const file = files[pathname];
    if (file) return new Response(Bun.file(file));
    if (/^\/fonts\/[\w.-]+$/.test(pathname)) {
      return new Response(Bun.file(join(kit, pathname)));
    }
    return new Response(html, { headers: { "content-type": "text/html" } });
  },
});

console.log(`Notifications sketch at ${server.url}`);
