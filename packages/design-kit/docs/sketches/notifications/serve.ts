import { join } from "node:path";

const kit = join(import.meta.dir, "../../../built");
const app = join(import.meta.dir, "../../../../../apps/mcp");
const files: Record<string, string> = {
  "/kit.css": join(kit, "kit.css"),
  "/base.css": join(app, "design/base.css"),
  "/mark.svg": join(app, "public/mark.svg"),
  "/sketch.css": join(import.meta.dir, "sketch.css"),
  "/providers/muse.png": join(import.meta.dir, "providers/muse.png"),
  "/providers/claudeAgent.svg": join(
    import.meta.dir,
    "providers/claudeAgent.svg",
  ),
  "/providers/codex.png": join(import.meta.dir, "providers/codex.png"),
};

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
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/sketch.js") {
      const build = await Bun.build({
        entrypoints: [join(import.meta.dir, "main.jsx")],
        target: "browser",
        define: { "process.env.NODE_ENV": '"production"' },
      });
      return new Response(build.outputs[0], {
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
