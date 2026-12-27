import { join } from "node:path";

const here = import.meta.dir;
const repo = join(here, "../../../../..");
const kit = join(repo, "packages/design-kit/built");
const app = join(repo, "apps/mcp");
const styles = {
  "/kit.css": join(kit, "kit.css"),
  "/base.css": join(app, "design/base.css"),
  "/sketch.css": join(here, "sketch.css"),
};

function asset(folder: string, name: string, extension: "svg" | "woff2") {
  if (!/^[\w.-]+$/.test(name) || !name.endsWith(`.${extension}`)) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(Bun.file(join(folder, name)));
}

const bundle = await Bun.build({
  entrypoints: ["sketch:main"],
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
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
});
const script = bundle.outputs[0];
if (!script) throw new Error("Could not bundle the Home Connection sketch.");

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(Bun.argv[2] ?? 4356),
  routes: {
    "/": new Response(
      `<!doctype html>
<html lang="en" data-theme="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Home Connection</title>
  ${Object.keys(styles)
    .map((path) => `<link rel="stylesheet" href="${path}">`)
    .join("")}
</head>
<body><div id="root"></div><script type="module" src="/sketch.js"></script></body>
</html>`,
      { headers: { "content-type": "text/html" } },
    ),
    "/sketch.js": new Response(script, {
      headers: { "content-type": "text/javascript" },
    }),
    "/mark.svg": () => new Response(Bun.file(join(app, "public/mark.svg"))),
    "/fonts/:name": (request) =>
      asset(join(kit, "fonts"), request.params.name, "woff2"),
    "/logos/:name": (request) =>
      asset(join(app, "public/logos"), request.params.name, "svg"),
    ...Object.fromEntries(
      Object.entries(styles).map(([path, file]) => [
        path,
        () => new Response(Bun.file(file)),
      ]),
    ),
  },
  fetch: () => new Response("Not found", { status: 404 }),
});

console.log(server.url.href);
