import { join } from "node:path";

const here = import.meta.dir;
const kit = join(here, "../../..");
const app = join(kit, "../../apps/mcp");

const bundle = await Bun.build({
  entrypoints: ["sketch:main"],
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "sketch-entry",
      setup(build) {
        build.onResolve({ filter: /^sketch:main$/ }, () => ({
          path: "main",
          namespace: "sketch",
        }));
        build.onLoad({ filter: /^main$/, namespace: "sketch" }, () => ({
          contents: `import { createRoot } from "react-dom/client";
          import { Sketch } from ${JSON.stringify(join(here, "sketch.tsx"))};
          createRoot(document.getElementById("root")).render(<Sketch />);`,
          loader: "tsx",
          resolveDir: app,
        }));
      },
    },
  ],
});
const script = bundle.outputs[0];
if (!script) throw new Error("Could not build the Activity sketch");

const page = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Activity · Agent Tools</title>
<link rel="stylesheet" href="/kit.css">
<link rel="stylesheet" href="/base.css">
<link rel="stylesheet" href="/sketch.css">
</head>
<body>
<div id="root"></div>
<script type="module" src="/sketch.js"></script>
</body>
</html>`;

const assets: Record<string, string> = {
  "/kit.css": join(kit, "built/kit.css"),
  "/base.css": join(app, "design/base.css"),
  "/sketch.css": join(here, "sketch.css"),
  "/mark.svg": join(app, "app/icon.svg"),
};
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(Bun.argv[2] ?? 0),
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/sketch.js")
      return new Response(script, {
        headers: { "content-type": "text/javascript" },
      });
    if (/^\/fonts\/[\w.-]+$/.test(pathname)) {
      return new Response(Bun.file(join(kit, "built", pathname)));
    }
    if (/^\/logos\/[\w-]+\.svg$/.test(pathname)) {
      return new Response(Bun.file(join(app, "public", pathname)));
    }
    if (/^\/harnesses\/[\w-]+\.svg$/.test(pathname)) {
      return new Response(Bun.file(join(here, pathname)));
    }
    const asset = assets[pathname];
    if (asset) return new Response(Bun.file(asset));
    return new Response(page, { headers: { "content-type": "text/html" } });
  },
});

console.log(`Activity sketch at http://127.0.0.1:${server.port}/`);
