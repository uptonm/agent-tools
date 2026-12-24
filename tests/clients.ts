import { mkdtemp, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { buildCli } from "./cli-binary";
import { OWNER } from "./fake-clerk";
import { PERMISSIONS } from "./fake-github-server";
import { approve, LINEAR_APP } from "./fake-linear-sign-in";
import type { LocalStack } from "./local-stack";

/** The name and value of `name=value; Path=/`. */
function splitCookie(cookie: string): [string, string] {
  const [pair = ""] = cookie.split(";");
  const [name = "", ...value] = pair.split("=");
  return [name, value.join("=")];
}

const decodeHtml = (html: string) =>
  html
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&");

/** What a page shows, without its scripts. */
export const visible = (page: string) =>
  decodeHtml(page.replace(/<script.*?<\/script>|<!--.*?-->/gs, ""));

/** The first form on a page that contains every marker: its HTML, and its hidden fields. */
export function findForm(page: string, ...markers: string[]) {
  const forms = page.match(/<form.*?<\/form>/gs) ?? [];
  const html = forms.find((form) =>
    markers.every((marker) => form.includes(marker)),
  );
  if (!html) throw new Error(`No form with ${markers.join(" and ")}.`);
  const attribute = (tag: string, name: string) =>
    decodeHtml(tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? "");
  const hidden = [...html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)].map(
    ([input]) => [attribute(input, "name"), attribute(input, "value")] as const,
  );
  return { action: attribute(html, "action"), hidden };
}

/** Everything that talks to the hosted app: machines, browsers and agents. */
export async function createClients(stack: LocalStack) {
  // The CLI as people get it: one compiled file.
  const cli = join(stack.folder, "agent-tools");
  await buildCli(cli);

  /** A machine of its own: a home folder and the real CLI, in its own process. */
  async function createMachine() {
    const home = await mkdtemp(join(stack.folder, "machine-"));
    const start = (argv: string[], piped = "") =>
      Bun.spawn([cli, ...argv], {
        stdin: Buffer.from(piped),
        env: {
          PATH: process.env.PATH,
          HOME: home,
          NODE_EXTRA_CA_CERTS: stack.clerk.certificate,
        },
        stdout: "pipe",
        stderr: "pipe",
      });
    const finish = async (child: ReturnType<typeof start>) => ({
      exitCode: await child.exited,
      stderr: await new Response(child.stderr).text(),
    });

    async function run(argv: string[], piped?: string) {
      const child = start(argv, piped);
      const stdout = await new Response(child.stdout).text();
      return { stdout, ...(await finish(child)) };
    }

    return {
      home,
      loginFile: join(home, ".config/agent-tools/login.json"),
      run: (...argv: string[]) => run(argv),
      runWithInput: (piped: string, ...argv: string[]) => run(argv, piped),
      /** Runs `login` and answers Clerk's approval page once the code appears. */
      async login(answer: Parameters<typeof stack.clerk.decide>[1]) {
        const child = start(["login", "--app", stack.app]);
        let stdout = "";
        let isAnswered = false;
        for await (const chunk of child.stdout) {
          stdout += Buffer.from(chunk).toString();
          const code = stdout.match(/asks for a code: (\S+)\n/)?.[1];
          if (!code || isAnswered) continue;
          stack.clerk.decide(code, answer);
          isAnswered = true;
        }
        return { stdout, ...(await finish(child)) };
      },
      async token(): Promise<string> {
        return JSON.parse(await readFile(this.loginFile, "utf8")).token;
      },
    };
  }

  async function createSignedInMachine() {
    const machine = await createMachine();
    const { exitCode, stderr } = await machine.login({ approvedBy: OWNER });
    if (exitCode !== 0) throw new Error(stderr);
    return machine;
  }

  /** A browser without JavaScript, signed in to Clerk as `userId`. */
  function createBrowser(userId?: string) {
    const cookies = new Map(
      (userId ? stack.clerk.sessionCookies(userId) : []).map(splitCookie),
    );
    async function open(
      path: string,
      init?: RequestInit & { headers?: Record<string, string> },
    ) {
      const cookie = [...cookies].map((pair) => pair.join("=")).join("; ");
      const response = await fetch(new URL(path, stack.app), {
        redirect: "manual",
        ...init,
        headers: {
          cookie,
          origin: stack.app,
          accept: "text/html",
          ...init?.headers,
        },
      });
      for (const set of response.headers.getSetCookie()) {
        cookies.set(...splitCookie(set));
      }
      return response;
    }
    return {
      open,
      /** Fills in and sends the first form that contains `marker`, or each of several. */
      async submit(
        path: string,
        marker: string | string[],
        fields: Record<string, string | File> = {},
      ) {
        const page = await (await open(path)).text();
        const body = new FormData();
        for (const [name, value] of findForm(page, ...[marker].flat()).hidden) {
          body.append(name, value);
        }
        for (const [name, value] of Object.entries(fields)) {
          body.append(name, value);
        }
        return { body, response: await open(path, { method: "POST", body }) };
      },
    };
  }

  async function callMcp(
    token: string,
    name: string,
    input: Record<string, unknown>,
  ) {
    const client = new Client({ name: "test", version: "0.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/api/mcp", stack.app), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    const { tools } = await client.listTools();
    const result = await client.callTool({ name, arguments: input });
    const content = result.content as { type: string; text: string }[];
    const { isError } = result;
    return { tools, isError, content, text: content[0]?.text ?? "" };
  }

  type Browser = ReturnType<typeof createBrowser>;

  /** Adds an App made by hand on Server setup. Returns what the page then says. */
  async function saveGithubApp(
    browser: Browser,
    fields: Record<string, string | File>,
  ) {
    const { response } = await browser.submit(
      "/server-setup",
      'name="privateKeyFile"',
      {
        appId: "",
        privateKey: "",
        privateKeyFile: new File([], ""),
        ...fields,
      },
    );
    return response.text();
  }

  /** Saves what the user types in for a connector. */
  const saveSettings = (
    browser: Browser,
    service: string,
    fields: Record<string, string>,
  ) => browser.submit("/connectors", [`value="${service}"`, ">Save<"], fields);

  /** Presses Connect and returns where the browser is sent. */
  async function pressConnect(
    browser: Browser,
    label: string,
    button = "Connect",
  ): Promise<URL> {
    const { response } = await browser.submit(
      "/connectors",
      `>${button} ${label}<`,
    );
    return new URL(response.headers.get("location") ?? "", stack.app);
  }

  /** Saves a service's app on Server setup. Returns what the page then says. */
  async function saveServerApp(
    browser: Browser,
    service: string,
    fields: Record<string, string>,
  ) {
    const marker = `value="${service}"`;
    const { response } = await browser.submit("/server-setup", marker, fields);
    return visible(await response.text());
  }

  /** The browser comes back from a service's page. Returns what this app then shows. */
  async function comeBack(
    browser: Browser,
    service: string,
    answer: Record<string, string>,
  ) {
    const query = new URLSearchParams(answer);
    const back = await browser.open(`/connectors/${service}/callback?${query}`);
    const page = await browser.open(back.headers.get("location") ?? "");
    return visible(await page.text());
  }

  /** Goes through Connect, or Reconnect, as a user does. Returns what the Connectors page then says. */
  async function connect(
    browser: Browser,
    label: string,
    approve: (page: URL) => URL,
  ): Promise<string> {
    const before = await (await browser.open("/connectors")).text();
    const isAgain = before.includes(`>Reconnect ${label}<`);
    const button = isAgain ? "Reconnect" : "Connect";
    let next = await pressConnect(browser, label, button);
    // It stays here when something is wrong before the service's page.
    if (next.origin !== stack.app) {
      const { pathname, search } = approve(next);
      const back = await browser.open(pathname + search);
      next = new URL(back.headers.get("location") ?? "", stack.app);
    }
    const page = await browser.open(next.pathname + next.search);
    return visible(await page.text());
  }

  /** A server with a GitHub App that is installed, and a user who is connected to it. */
  async function setUpGithub(browser: Browser) {
    const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
    app.isInstalled = true;
    await saveGithubApp(browser, { appId: String(app.id), privateKey: pem });
    await pressConnect(browser, "GitHub");
    return { app, pem };
  }

  /** Adds the server's Linear app. Returns what the page then says. */
  async function saveLinearApp(browser: Browser, app = LINEAR_APP) {
    const { response } = await browser.submit(
      "/server-setup",
      'value="linear"',
      app,
    );
    return response.text();
  }

  /** Signs in on Linear's page, on a server that has a Linear app. */
  async function connectLinear(
    browser: Browser,
    options?: Parameters<typeof approve>[1],
  ) {
    const back = approve(await pressConnect(browser, "Linear"), options);
    return browser.open(back.pathname + back.search);
  }

  /** A server with a Linear app, and a user who is connected to it. */
  async function setUpLinear(browser: Browser) {
    await saveLinearApp(browser);
    await connectLinear(browser);
  }

  return {
    cli,
    comeBack,
    saveSettings,
    pressConnect,
    connect,
    saveLinearApp,
    connectLinear,
    setUpLinear,
    saveGithubApp,
    saveServerApp,
    setUpGithub,
    createMachine,
    createSignedInMachine,
    createBrowser,
    callMcp,
  };
}
