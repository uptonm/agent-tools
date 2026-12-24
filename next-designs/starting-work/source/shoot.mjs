// Takes the pictures: node shoot.mjs <built folder> <screens folder> [names]. Needs playwright.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";
const [built, screens, only] = process.argv.slice(2);
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const path = normalize(new URL(req.url, "http://x").pathname);
  try { const body = await readFile(join(built, path === "/" ? "index.html" : path)); res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "text/html" }).end(body); }
  catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((done) => server.once("listening", done));
const at = `http://127.0.0.1:${server.address().port}/`;
const SHOTS = [
  ["dispatch-1-start", "start", 390], ["dispatch-2-working", "working", 390], ["dispatch-3-done", "done", 390], ["dispatch-3-done", "done", 1280],
  ["dispatch-4-who-does-what", "who", 390], ["dispatch-4-who-does-what", "who", 1280], ["dispatch-5-empty", "nobody", 390], ["dispatch-6-out-of-credits", "credits", 390],
  ["triggers-1-list", "list", 390], ["triggers-1-list", "list", 1280], ["triggers-2-edit", "edit", 390], ["triggers-3-empty", "nothing", 390], ["triggers-4-storm", "storm", 390],
  ["boris-1-agent", "boris", 390], ["boris-1-agent", "boris", 1280], ["boris-2-set-up", "setup", 390], ["boris-3-needs-sudo", "sudo", 390],
].filter(([name]) => !only || only.split(",").some((part) => name.includes(part)));
if (!SHOTS.length) { console.log(`No picture is called ${only}`); process.exit(1); }
const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
const problems = [];
try {
  const context = await browser.newContext({ deviceScaleFactor: 2, reducedMotion: "reduce", colorScheme: "dark" });
  const tab = await context.newPage();
  tab.on("pageerror", (e) => problems.push(String(e)));
  tab.on("response", (r) => r.status() >= 400 && !r.url().includes("favicon") && problems.push(`${r.status()} ${r.url()}`));
  for (const v of ["before", "after"]) { await tab.setViewportSize({ width: 390, height: 510 }); await tab.goto(`${at}site.html?v=${v}`); await tab.evaluate(() => document.fonts.ready); await tab.screenshot({ path: join(built, `site-${v}.png`) }); }
  for (const [name, page, width] of SHOTS) {
    const least = width < 768 ? 844 : 800;
    await tab.setViewportSize({ width, height: least }); await tab.goto(`${at}?p=${page}`); await tab.waitForSelector(".sw-app"); await tab.evaluate(() => document.fonts.ready);
    // The page scrolls inside of the frame, so make the window as high as all of it.
    const more = await tab.evaluate(() => Math.max(0, ...[...document.querySelectorAll(".sw-body *")].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight - e.clientHeight)));
    if (more && !(await tab.$(".ls-sheet"))) await tab.setViewportSize({ width, height: least + more });
    const wide = await tab.evaluate(() => [...document.querySelectorAll(".ls-page, .ls-page *, .sw-bar *, .ls-sheet *")].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length);
    if (wide) problems.push(`${name}-${width}: ${wide} parts are wider than the page`);
    await tab.waitForTimeout(150);
    await tab.screenshot({ path: join(screens, `${name}-${width}.png`) });
  }
} finally { await browser.close(); server.close(); }
console.log(problems.length ? problems.join("\n") : `${SHOTS.length} pictures, no problems`);
