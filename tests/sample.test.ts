import { expect, test } from "bun:test";
import { exists, mkdtemp } from "node:fs/promises";
import { connect, createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { idleAfter, openDoor } from "../scripts/pull-request/sample/door";

/** Only what `bun run sample` adds. The pictures of each pull request show that the site in it runs. */

test("the sample signs a browser in, and never leads out of itself", async () => {
  /** Stands in for the site: it answers with the redirect that a test asks for. */
  const site = Bun.serve({
    port: 0,
    fetch(request, server) {
      if (request.headers.get("upgrade") === "websocket") {
        if (server.upgrade(request)) return;
      }
      const { searchParams } = new URL(request.url);
      const to = searchParams.get("to");
      if (!to) return new Response(request.headers.get("cookie"));
      return searchParams.has("action")
        ? new Response(null, { headers: { "x-action-redirect": `${to};push` } })
        : new Response(null, { status: 307, headers: { location: to } });
    },
    websocket: {
      message(ws, message) {
        ws.send(message);
      },
    },
  });
  const unix = join(await mkdtemp(join(tmpdir(), "sample-")), "door");
  let visits = 0;
  const door = openDoor(
    {
      app: site.url.origin,
      cookies: ["__session=made-up", "__client_uat=1"],
      signInPage: "https://localhost:1/sign-in",
    },
    unix,
    () => visits++,
  );
  const open = (path: string, headers = {}) =>
    fetch(`http://localhost:4321${path}`, {
      ...{ unix, headers, redirect: "manual" },
    });
  const leadsTo = async (to: string, more = {}) => {
    const query = new URLSearchParams({ to, ...more });
    const { headers } = await open(`/somewhere?${query}`);
    return headers.get("location") ?? headers.get("x-action-redirect");
  };

  const signedIn = await open("/sample/sign-in?to=/agents");
  expect(signedIn.headers.get("location")).toBe("/agents");
  const cookies = signedIn.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0]);
  const page = await open("/agents", { cookie: cookies.join("; ") });
  expect(await page.text()).toBe("__session=made-up; __client_uat=1");
  expect(visits).toBe(2);

  // The site knows itself by three addresses.
  for (const own of [
    "",
    site.url.origin,
    "http://localhost:4321",
    "https://tools.example.com",
  ]) {
    expect(await leadsTo(`${own}/tasks?plan=1`)).toBe("/tasks?plan=1");
  }
  const back = encodeURIComponent("https://tools.example.com/tasks");
  expect(
    await leadsTo(`https://localhost:1/sign-in?redirect_url=${back}`),
  ).toBe("/sample/sign-in?to=%2Ftasks");

  // Nor does an address that looks like a path of its own.
  const twice = await open(
    "/sample/sign-in?to=http://localhost:4321//a.example",
  );
  expect(twice.headers.get("location")).toBe("/a.example");
  // Another site can give this machine a name of its own, and gets nothing.
  for (const path of ["/sample/sign-in", "/agents"]) {
    const other = await fetch(`http://a.example${path}`, { unix });
    expect([other.status, other.headers.getSetCookie()]).toEqual([403, []]);
  }

  // A browser on another port still gets the hot reload socket, as on a Mac.
  const proxy = createServer((browser) => {
    const inner = connect(unix);
    browser.on("error", () => inner.destroy());
    inner.on("error", () => browser.destroy());
    browser.pipe(inner).pipe(browser);
  });
  proxy.listen(0, "127.0.0.1");
  await new Promise((resolve) => proxy.once("listening", resolve));
  const opened = proxy.address();
  if (opened === null || typeof opened === "string") throw new Error("port");
  const beforeHot = visits;
  const hot = await new Promise<string>((resolve, reject) => {
    const ws = new WebSocket(
      `ws://localhost:${opened.port}/_next/hmr?id=sample`,
    );
    ws.addEventListener("open", () => ws.send("reload"));
    ws.addEventListener("message", ({ data }) => {
      ws.close();
      resolve(String(data));
    });
    ws.addEventListener("error", () => reject(new Error("hot")));
  });
  expect(hot).toBe("reload");
  proxy.close();
  const stranger = await fetch("http://a.example/_next/hmr", {
    unix,
    headers: { upgrade: "websocket", connection: "Upgrade" },
  });
  expect(stranger.status).toBe(403);
  expect(visits).toBe(beforeHot);

  const outside = "/sample/outside?to=https%3A%2F%2Flinear.app";
  const linear = "https://linear.app/oauth/authorize?client_id=made-up";
  expect(await leadsTo(linear)).toBe(outside);
  expect(await leadsTo(linear, { action: "" })).toBe(`${outside};push`);
  expect(await (await open(outside)).text()).toContain("https://linear.app.");
  await Promise.all([door.stop(true), site.stop(true)]);
});

test("the live sample ends when visits stop", async () => {
  const ended = Promise.withResolvers<void>();
  const visit = idleAfter(400, ended.resolve);
  let open = true;
  void ended.promise.then(() => {
    open = false;
  });
  for (let i = 0; i < 5; i++) {
    await Bun.sleep(100);
    expect(open).toBe(true);
    visit();
  }
  await ended.promise;
  expect(open).toBe(false);
});

test("the sample ends with all that it started, however often it's told to", async () => {
  const folder = await mkdtemp(join(tmpdir(), "sample-"));
  const script = `
    import { endAsOne } from "./scripts/pull-request/sample/ending";
    // The command has it too, and nothing in there may listen for Ctrl+C.
    import "./scripts/pull-request/runs";
    await endAsOne(${JSON.stringify(folder)}, async ({ follow }) => {
      await Bun.write(${JSON.stringify(join(folder, "some/file"))}, "");
      const child = Bun.spawn(["sh", "-c", "sleep 60 & echo Started.; wait"], {
        ...{ detached: true, stdout: "inherit" },
      });
      await follow(child).exited;
      throw new Error("What it had started is gone.");
    });`;
  const command = Bun.spawn(["bun", "-e", script], {
    ...{ cwd: join(import.meta.dir, ".."), stdout: "pipe", stderr: "pipe" },
  });
  let output = "";
  // It's open for as long as anything is there that the command started.
  for await (const chunk of command.stdout) {
    if (!output) for (let i = 0; i < 3; i++) command.kill("SIGINT");
    output += Buffer.from(chunk).toString();
  }
  expect(await command.exited).toBe(0);
  expect(await new Response(command.stderr).text()).toBe("");
  expect(output).toBe("Started.\nStopped.\n");
  expect(await exists(folder)).toBe(false);
});
