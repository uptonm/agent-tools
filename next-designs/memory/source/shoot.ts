/**
 * Builds the prototype and takes the pictures.
 *
 *   flock /tmp/agent-tools-heavy.lock bun next-designs/memory/source/shoot.ts [name ...]
 *
 * Needs CHROME, the path of a headless Chrome, and REACT, a node_modules with react and react-dom 18.3.1.
 */
import { join } from "node:path";

const here = import.meta.dir;
const repo = join(here, "../../..");
const { CHROME, REACT } = process.env;
if (!CHROME || !REACT) throw new Error("Set CHROME and REACT.");

/** Name, page, and whether it's also taken wide. */
const SHOTS: [string, string, boolean?][] = [
  ["rules", "p=rules", true],
  ["rules-empty", "p=rules&s=empty"],
  ["rules-full", "p=rules&s=full"],
  ["rules-who-has-them", "p=who", true],
  ["rules-suggested", "p=suggested", true],
  ["notes", "p=notes"],
  ["notes-empty", "p=notes&s=empty"],
  ["note", "p=note", true],
  ["note-disagree", "p=disagree"],
  ["note-about-a-person", "p=person"],
  ["note-delete", "p=delete"],
  ["skills", "p=skills", true],
  ["skills-empty", "p=skills&s=empty"],
  ["skill", "p=skill"],
];

const built = await Bun.build({ entrypoints: [join(here, "app.jsx")], tsconfig: join(here, "tsconfig.json") });
if (!built.success) throw new AggregateError(built.logs);
const app = await built.outputs[0].text();

const ROOTS: Record<string, string> = {
  kit: join(repo, "packages/design-kit/export"),
  mcp: join(repo, "apps/mcp"),
  logos: join(repo, "apps/mcp/public/logos"),
  source: here,
  react: REACT,
};
// The fonts go into the stylesheet. Without them there's no text at all on a machine that has none of its own.
const fonts = join(ROOTS.kit, "fonts");
let tokens = await Bun.file(join(ROOTS.kit, "tokens.css")).text();
for (const [address, file] of tokens.matchAll(/url\("fonts\/([\w-]+\.woff2)"\)/g))
  tokens = tokens.replace(address, `url("data:font/woff2;base64,${Buffer.from(await Bun.file(join(fonts, file)).arrayBuffer()).toString("base64")}")`);

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/") return new Response(Bun.file(join(here, "index.html")));
    if (pathname === "/app.js") return new Response(app, { headers: { "content-type": "text/javascript" } });
    if (pathname === "/kit/tokens.css") return new Response(tokens, { headers: { "content-type": "text/css" } });
    const [, root, ...path] = pathname.split("/");
    return ROOTS[root] ? new Response(Bun.file(join(ROOTS[root], ...path))) : new Response(null, { status: 404 });
  },
});

const chrome = Bun.spawn(
  [CHROME, "--no-sandbox", "--remote-debugging-port=0", "--hide-scrollbars", "--disable-gpu", "--renderer-process-limit=1", "about:blank"],
  { stderr: "pipe", stdout: "ignore" },
);
try {
  let log = "";
  for await (const chunk of chrome.stderr) {
    log += new TextDecoder().decode(chunk);
    if (log.includes("DevTools listening on ")) break;
  }
  const port = log.match(/ws:\/\/127\.0\.0\.1:(\d+)/)?.[1];
  const [tab] = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener("open", done, { once: true }));
  let id = 0;
  const send = (method: string, params = {}) =>
    new Promise<any>((done, fail) => {
      const mine = ++id;
      const hear = ({ data }: MessageEvent) => {
        const { id: theirs, result, error } = JSON.parse(data as string);
        if (theirs !== mine) return;
        socket.removeEventListener("message", hear);
        error ? fail(new Error(error.message)) : done(result);
      };
      socket.addEventListener("message", hear);
      socket.send(JSON.stringify({ id: mine, method, params }));
    });
  const evaluate = async (expression: string) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const size = (width: number, height: number) =>
    send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: width < 768 });

  const wanted = process.argv.slice(2);
  for (const [name, query, isWide] of SHOTS) {
    if (wanted.length > 0 && !wanted.includes(name)) continue;
    for (const [width, least] of isWide ? [[390, 844], [1280, 800]] : [[390, 844]]) {
      await size(width, least);
      // Until it's drawn, with its logos and fonts. Chrome sometimes fails to read a font, and then it takes another try.
      for (let tries = 1; ; tries++) {
        const address = `?${query}&try=${tries}`;
        await send("Page.navigate", { url: `${server.url}${address}` });
        const failed = await evaluate(`(async () => {
          while (location.search !== "${address}" || !document.querySelector(".app")) await new Promise((r) => setTimeout(r, 30));
          await Promise.all([...document.images].map((i) => i.decode().catch(() => {})));
          const loads = await Promise.allSettled([...document.fonts].map((font) => font.load()));
          return [...document.fonts].map((font, i) => font.family + " " + font.status + " " + (loads[i].reason ?? "")).filter((line) => !line.includes(" loaded "));
        })()`);
        if (failed.length === 0) break;
        console.warn(`${name}-${width}, try ${tries}: ${failed.join(", ")}`);
        if (tries === 12) throw new Error("The fonts don't load.");
      }
      // As high as what's on it, so that nothing is cut off.
      const more = await evaluate(`Math.max(0, ...[...document.querySelectorAll(".scroll")].map((e) => e.scrollHeight - e.clientHeight))`);
      const wide = await evaluate(`document.documentElement.scrollWidth`);
      if (wide > width) console.warn(`${name}: ${wide - width}px too wide`);
      if (more > 0) await size(width, least + more);
      await Bun.sleep(150);
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      await Bun.write(join(here, "../screens", `${name}-${width}.png`), Buffer.from(data, "base64"));
      console.log(`${name}-${width}.png ${least + more}`);
    }
  }
} finally {
  chrome.kill();
  server.stop(true);
}
