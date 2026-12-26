import { join } from "node:path";

const here = import.meta.dir;
const kit = join(here, "../../../built");
const repo = join(here, "../../../../..");
const app = join(repo, "apps/mcp");

const script = await Bun.build({
  entrypoints: [join(here, "main.jsx")],
  target: "browser",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  packages: "bundle",
  plugins: [
    {
      name: "use-site-react-dom",
      setup(build) {
        build.onResolve({ filter: /^react-dom\/client$/ }, () => ({
          path: join(app, "node_modules/react-dom/client.js"),
        }));
      },
    },
  ],
});

const page = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Approvals</title>
<link rel="stylesheet" href="/kit.css">
<link rel="stylesheet" href="/base.css">
<link rel="stylesheet" href="/sketch.css">
</head>
<body><div id="root"></div><script type="module" src="/main.js"></script></body>
</html>`;

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(Bun.argv[2] ?? 4321),
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/main.js") return new Response(script.outputs[0]);
    if (pathname === "/kit.css")
      return new Response(Bun.file(join(kit, "kit.css")));
    if (pathname === "/base.css")
      return new Response(Bun.file(join(app, "design/base.css")));
    if (pathname === "/sketch.css")
      return new Response(Bun.file(join(here, "sketch.css")));
    if (pathname === "/evidence.png")
      return new Response(Bun.file(join(here, "evidence.png")));
    if (/^\/fonts\/[\w.-]+$/.test(pathname))
      return new Response(Bun.file(join(kit, pathname)));
    if (pathname === "/" || pathname === "/empty" || pathname === "/loading") {
      return new Response(page, { headers: { "content-type": "text/html" } });
    }
    return new Response("Not found", { status: 404 });
  },
});

console.log(`Approvals sketch at http://127.0.0.1:${server.port}/`);
