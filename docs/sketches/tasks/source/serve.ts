import {
  existsSync,
  mkdirSync,
  realpathSync,
  symlinkSync,
  watch,
} from "node:fs";
import { dirname, join } from "node:path";

/**
 * Shows the sketches while somebody works on them: bun serve.ts [port].
 * Builds the page anew for each look, and reloads an open one when a file
 * here is saved. Only this machine can open it.
 */

const HERE = import.meta.dir;
const REPO = join(HERE, "../../../..");
const APP = join(REPO, "apps/mcp");
const KIT = join(REPO, "packages/design-kit/built");

// The folder is no workspace, so it borrows the site's packages.
for (const name of ["react", "react-dom", "@agent-tools/design-kit"]) {
  const link = join(HERE, "node_modules", name);
  mkdirSync(dirname(link), { recursive: true });
  if (!existsSync(link)) {
    symlinkSync(realpathSync(join(APP, "node_modules", name)), link);
  }
}

/** The styles of the real site, in its order, and then the sketches' own. */
const STYLES: Record<string, string> = {
  "/kit.css": join(KIT, "kit.css"),
  "/base.css": join(APP, "design/base.css"),
  "/untrusted.css": join(APP, "app/untrusted.css"),
  "/sketch.css": join(HERE, "sketch.css"),
};

const PAGE = `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Tasks, sketched</title>
${Object.keys(STYLES)
  .map((href) => `<link rel="stylesheet" href="${href}">`)
  .join("\n")}
</head>
<body>
<div id="root"></div>
<script type="module" src="/main.js"></script>
<script>new EventSource("/changes").onmessage = () => location.reload();</script>
</body>
</html>`;

/** In a process of its own, so that it sees every file as it is now. */
async function script(): Promise<Response> {
  const build = Bun.spawn(
    [
      process.execPath,
      "build",
      join(HERE, "main.tsx"),
      "--target=browser",
      '--define=process.env.NODE_ENV="production"',
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  const [code, said] = await Promise.all([
    new Response(build.stdout).text(),
    new Response(build.stderr).text(),
  ]);
  const failed = (await build.exited) !== 0;
  return new Response(
    failed
      ? `document.body.innerHTML = "<pre></pre>"; document.querySelector("pre").textContent = ${JSON.stringify(said)};`
      : code,
    { headers: { "content-type": "text/javascript" } },
  );
}

const open = new Set<ReadableStreamDefaultController<string>>();
watch(HERE, { recursive: true }, (_, file) => {
  if (!file || file.startsWith("node_modules") || file.startsWith("out")) {
    return;
  }
  for (const page of open) page.enqueue("data: changed\n\n");
});

/** Told once in a while, so that no browser gives up waiting. */
setInterval(() => {
  for (const page of open) page.enqueue(": still here\n\n");
}, 20_000);

function wantedPort(): number {
  const flag = Number(Bun.argv[2]);
  return flag > 0 ? flag : 4320;
}

function start(port: number) {
  return Bun.serve({
    hostname: "127.0.0.1",
    port,
    idleTimeout: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/main.js") return script();
      if (pathname === "/changes") {
        let mine: ReadableStreamDefaultController<string>;
        const stream = new ReadableStream<string>({
          start(controller) {
            mine = controller;
            open.add(controller);
          },
          cancel() {
            open.delete(mine);
          },
        });
        return new Response(stream, {
          headers: {
            "content-type": "text/event-stream",
            "cache-control": "no-store",
          },
        });
      }
      const style = STYLES[pathname];
      if (style) return new Response(Bun.file(style));
      if (/^\/fonts\/[\w.-]+$/.test(pathname)) {
        return new Response(Bun.file(join(KIT, pathname)));
      }
      return new Response(PAGE, { headers: { "content-type": "text/html" } });
    },
  });
}

let server: ReturnType<typeof start> | undefined;
for (let port = wantedPort(); !server; port++) {
  try {
    server = start(port);
  } catch {
    // Taken. The next one.
  }
}
console.log(`The sketches are at http://127.0.0.1:${server.port}/`);
