import { createRequire } from "node:module";
import { join } from "node:path";

const here = import.meta.dir;
const kit = join(here, "../../..");
const app = join(kit, "../../apps/mcp");
const requireFromApp = createRequire(join(app, "package.json"));

const build = await Bun.build({
  entrypoints: [join(here, "mount.js")],
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [
    {
      name: "site-react",
      setup(builder) {
        builder.onResolve({ filter: /^react-dom\/client$/ }, ({ path }) => ({
          path: requireFromApp.resolve(path),
        }));
      },
    },
  ],
});
const entry = build.outputs[0];
if (!entry) throw new Error(build.logs.join("\n"));

async function asset(path: string) {
  const file = Bun.file(path);
  return `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`;
}

const kitCss = await Bun.file(join(kit, "built/kit.css")).text();
const fonts = await Promise.all(
  Array.from(
    kitCss.matchAll(/url\("(fonts\/[^"]+)"\)/g),
    async ([, path]) =>
      [path, await asset(join(kit, "built", path ?? ""))] as const,
  ),
);
const styles = [
  fonts.reduce(
    (css, [path, url]) => css.replace(`"${path}"`, `"${url}"`),
    kitCss,
  ),
  await Bun.file(join(app, "design/base.css")).text(),
  await Bun.file(join(app, "app/untrusted.css")).text(),
  await Bun.file(join(here, "sketch.css")).text(),
];
const mark = await asset(join(app, "public/mark.svg"));
const script = (await entry.text()).replaceAll("</script", "<\\/script");

process.stdout.write(`<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Machines · UPT-357 sketch</title>
<style>${styles.join("\n")}</style>
</head>
<body><div id="root" data-mark="${mark}"></div><script type="module">${script}</script></body>
</html>`);
