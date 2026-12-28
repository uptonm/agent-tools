import { join } from "node:path";

const here = import.meta.dir;
const kit = join(here, "../../..");
const app = join(kit, "../../apps/mcp");

const files: Record<string, string> = {
  "/kit.css": join(kit, "built/kit.css"),
  "/claude.svg": join(here, "claude.svg"),
  "/base.css": join(app, "design/base.css"),
  "/untrusted.css": join(app, "app/untrusted.css"),
  "/sketch.css": join(here, "sketch.css"),
};

const page = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Agents · Design sketch</title>
${Object.keys(files)
  .filter((path) => path.endsWith(".css"))
  .map((path) => `<link rel="stylesheet" href="${path}">`)
  .join("\n")}
</head>
<body>
<div id="root"></div>
<script type="module" src="/sketch.js"></script>
</body>
</html>`;

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(Bun.argv[2] ?? 4321),
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/sketch.js") {
      const result = await Bun.build({
        entrypoints: [join(here, "mount.jsx")],
        target: "browser",
        plugins: [
          {
            name: "app-dependencies",
            setup(build) {
              build.onResolve(
                { filter: /^react-dom\/client$/ },
                ({ path }) => ({
                  path: Bun.resolveSync(path, app),
                }),
              );
            },
          },
        ],
        define: { "process.env.NODE_ENV": '"production"' },
      });
      const script = result.outputs[0];
      if (!script) return new Response(result.logs.join("\n"), { status: 500 });
      return new Response(script);
    }
    const file = files[pathname];
    if (file) return new Response(Bun.file(file));
    if (/^\/fonts\/[\w.-]+$/.test(pathname)) {
      return new Response(Bun.file(join(kit, "built", pathname)));
    }
    return new Response(page, { headers: { "content-type": "text/html" } });
  },
});

console.log(server.url.href);
