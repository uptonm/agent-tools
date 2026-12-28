import { chmod, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { hostname } from "node:os";
import { join } from "node:path";
import { connectors } from "@agent-tools/catalog";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { buildCli } from "./cli-binary";
import { OWNER, type SessionOptions } from "./fake-clerk";
import { PERMISSIONS } from "./fake-github-server";
import { approve } from "./fake-linear-sign-in";
import type { LocalStack } from "./local-stack";

/**
 * The page of one machine, where each of its sign-ins has a button. The name
 * is in the query. A machine that a test signs in has this one's name.
 */
export const machinePage = (name = hostname()) =>
  `/machines/one?${new URLSearchParams({ name })}`;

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
  decodeHtml(assembled(page.replace(/<script.*?<\/script>|<!--.*?-->/gs, "")));

/**
 * A page with a loading state comes in pieces when it's long. This puts each
 * piece where it belongs, as the page's scripts would in a browser.
 */
function assembled(page: string): string {
  const place = /<template id="P:([0-9a-f]+)"><\/template>/.exec(page);
  if (!place) return page;
  const open = `<div hidden id="S:${place[1]}">`;
  const start = page.indexOf(open);
  if (start < 0) return page;
  const tags = /<div\b|<\/div>/g;
  tags.lastIndex = start + open.length;
  let depth = 1;
  let tag: RegExpExecArray | null = null;
  while (depth > 0) {
    tag = tags.exec(page);
    if (!tag) return page;
    depth += tag[0] === "</div>" ? -1 : 1;
  }
  const piece = page.slice(start + open.length, tag?.index);
  const rest = page.slice(0, start) + page.slice(tags.lastIndex);
  return assembled(rest.replace(place[0], () => piece));
}

const attribute = (tag: string, name: string) =>
  decodeHtml(tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1] ?? "");

/** What a browser sends for a form that nobody has filled in. */
const untouched = (form: string) =>
  [...form.matchAll(/<input[^>]*>|<select[^>]*>.*?<\/select>/gs)]
    .map(([field]) => field)
    .filter((field) => attribute(field, "name"))
    .filter(
      (field) => !/ type="checkbox"/.test(field) || / checked=/.test(field),
    )
    .map((field) => {
      const chosen =
        field.match(/<option[^>]* selected=[^>]*>/) ??
        field.match(/<option[^>]*>/);
      return [
        attribute(field, "name"),
        attribute(chosen?.[0] ?? field, "value"),
      ] as const;
    });

/** The first form on a page that contains every marker: where it goes, what it sends, and its hidden fields. */
export function findForm(page: string, ...markers: string[]) {
  const forms = page.match(/<form.*?<\/form>/gs) ?? [];
  const html = forms.find((form) =>
    markers.every((marker) => form.includes(marker)),
  );
  if (!html) throw new Error(`No form with ${markers.join(" and ")}.`);
  const hidden = [...html.matchAll(/<input[^>]*type="hidden"[^>]*>/g)].map(
    ([input]) => [attribute(input, "name"), attribute(input, "value")] as const,
  );
  // A field can be somewhere else on the page, and name its form.
  const id = attribute(html, "id");
  const elsewhere = id
    ? [...page.matchAll(/<input[^>]*>/g)]
        .map(([input]) => input)
        .filter((input) => attribute(input, "form") === id)
    : [];
  return {
    action: attribute(html, "action"),
    untouched: untouched([...elsewhere, html].join("")),
    hidden,
  };
}

/** The code that the CLI says the page shows. */
export const codeIn = (output: string) =>
  output.match(/shows this code: (\S+)\n/)?.[1];

/** What somebody fills in. `undefined` is a box they untick. */
export type Fields = Record<string, string | File | undefined>;

/** The page of the connector with this name. */
export function pageOf(label: string): string {
  const connector = connectors.find((each) => each.label === label);
  if (!connector) throw new Error(`No connector is called ${label}.`);
  return `/connectors/${connector.service}`;
}

/** How a connector or the Home Connection is doing, by its page. The last one, as "Checking…" comes before it. */
export const stateOn = (page: string) =>
  [
    ...page.matchAll(
      /(<dd>)?<span class="ls-status"><span[^>]*><\/span>([^<]*)/g,
    ),
  ]
    // A fact on the page can have a state of its own.
    .filter(([, fact]) => !fact)
    .at(-1)?.[2] ?? "";

/** Which way each call on a page came in, by its label. A call without one isn't here. */
export const waysOn = (page: string) =>
  Array.from(
    page.matchAll(
      /<span class="ls-badge[^>]*><svg.*?<\/svg>(MCP|CLI)<\/span>/g,
    ),
    ([, label]) => label,
  );

/** What a page says about something, by name: the account of a connector, for one. */
export const factsOn = (page: string): Record<string, string> =>
  Object.fromEntries(
    [...page.matchAll(/<dt>([^<]*)<\/dt><dd>([^<]*)<\/dd>/g)].map(
      ([, name, value]) => [name, value],
    ),
  );

/** What tells apart the forms of a service that's connected in steps. */
export const CHECK_ADDRESS = ">Check<";
export const ACCEPT_ADDRESS = ">Yes, that’s mine<";
export const BRING_KEY = ">Paste and connect<";
export const SIGN_IN = ">Sign in to ";
export const OPEN_ITS_PAGE = ">Open Home Assistant<";

/** Everything that talks to the hosted app: machines, browsers and agents. The CLI is the one of `repo`. */
export async function createClients(stack: LocalStack, repo?: string) {
  // The CLI as people get it: one compiled file.
  const cli = join(stack.folder, "agent-tools");
  await buildCli(cli, repo);

  /** A machine of its own: a home folder and the real CLI, in its own process. */
  async function createMachine(
    options: {
      cli?: string;
      env?: Record<string, string>;
      /** A folder that's there, for a user among others on one machine. */
      home?: string;
      /**
       * The agent that every command from here names, as its app's settings
       * do. Its sign-in is in a file of its own, next to the machine's.
       */
      agent?: string;
    } = {},
  ) {
    const home =
      options.home ?? (await mkdtemp(join(stack.folder, "machine-")));
    const loginFile = join(home, ".config/agent-tools/login.json");
    const agentFile = (name: string) =>
      join(home, ".config/agent-tools/agents", `${name}.json`);
    const start = (argv: string[], piped = "") =>
      Bun.spawn([options.cli ?? cli, ...argv], {
        stdin: Buffer.from(piped),
        env: {
          PATH: process.env.PATH,
          HOME: home,
          NODE_EXTRA_CA_CERTS: stack.clerk.certificate,
          ...options.env,
          ...(options.agent && { AGENT_TOOLS_AGENT: options.agent }),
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

    /** Runs a command that prints a code and waits, and `answer` once the code appears. */
    async function untilAnswered(
      argv: string[],
      answer: (code: string) => unknown,
    ) {
      const child = start(argv);
      let stdout = "";
      let isAnswered = false;
      for await (const chunk of child.stdout) {
        stdout += Buffer.from(chunk).toString();
        const code = codeIn(stdout);
        if (!code || isAnswered) continue;
        isAnswered = true;
        await answer(code);
      }
      return { stdout, ...(await finish(child)) };
    }

    return {
      home,
      /** The machine's own sign-in, which a call that names nobody uses. */
      loginFile,
      /** Where an agent with this name has its own. */
      agentFile,
      /** The sign-in that a call from here uses: the agent's that it names, or the machine's own. */
      signInFile: options.agent ? agentFile(options.agent) : loginFile,
      start,
      run: (...argv: string[]) => run(argv),
      runWithInput: (piped: string, ...argv: string[]) => run(argv, piped),
      /** Runs `login`, and `answer` once the code appears. Unless it says otherwise, the owner connects the machine. */
      login(
        answer: (code: string) => unknown = connectMachine,
        flags = ["--app", stack.app],
      ) {
        return untilAnswered(["login", ...flags], answer);
      },
      /**
       * Runs `agent add`, and `answer` once the code appears. The command runs
       * `sudo`, so it's only for a machine whose path has a stand-in and
       * nothing else: see `standInSudo`.
       */
      addAgent(
        name: string,
        answer: (code: string) => unknown = (code) => allowAgent(code),
        flags = ["--machine", "boris", "--app", stack.app],
      ) {
        if (options.env?.PATH === undefined) {
          throw new Error("A test never runs this machine's own sudo.");
        }
        return untilAnswered(["agent", "add", name, ...flags], answer);
      },
      async token(): Promise<string> {
        return JSON.parse(await readFile(this.signInFile, "utf8")).token;
      },
    };
  }

  async function createSignedInMachine(
    options?: Parameters<typeof createMachine>[0],
  ) {
    const machine = await createMachine(options);
    const { exitCode, stderr } = await machine.login();
    if (exitCode !== 0) throw new Error(stderr);
    return machine;
  }

  /** A browser without JavaScript, signed in to Clerk as `userId`, for this app unless `site` says otherwise. */
  function createBrowser(
    userId?: string,
    site?: string | null,
    session?: SessionOptions,
  ) {
    const cookies = new Map(
      (userId ? stack.clerk.sessionCookies(userId, site, session) : []).map(
        splitCookie,
      ),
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
      /** Gets another session from Clerk. Its script on a page gets one that says which site it's for. */
      renewSession(site?: string | null) {
        if (!userId) throw new Error("Nobody is signed in.");
        for (const cookie of stack.clerk.sessionCookies(userId, site)) {
          cookies.set(...splitCookie(cookie));
        }
      },
      /** Fills in and sends the first form that contains `marker`, or each of several. */
      async submit(
        path: string,
        marker: string | string[],
        fields: Fields = {},
      ) {
        const page = await (await open(path)).text();
        const form = findForm(page, ...[marker].flat());
        const body = new FormData();
        for (const [name, value] of form.untouched) body.append(name, value);
        for (const [name, value] of Object.entries(fields)) {
          if (value === undefined) body.delete(name);
          else body.set(name, value);
        }
        return { body, response: await open(path, { method: "POST", body }) };
      },
    };
  }

  /** Types a machine's code, as its owner does. Returns where the question is, or a problem. */
  async function enterCode(code: string, browser = createBrowser(OWNER)) {
    const { response } = await browser.submit("/device", 'name="code"', {
      code,
    });
    return response.headers.get("location") ?? "";
  }

  /**
   * Answers the machine that shows this code. Returns what the page then says.
   * `as` is what the owner picks there for a machine that they connect: without
   * it, the page's own choice counts, which is "Unnamed".
   */
  async function answerMachine(
    code: string,
    answer: "connected" | "denied",
    browser = createBrowser(OWNER),
    as?: "owner" | "unnamed",
  ) {
    const question = await enterCode(code, browser);
    const { response } = await browser.submit(question, 'name="answer"', {
      answer,
      as,
    });
    const outcome = response.headers.get("location") ?? "";
    return visible(await (await browser.open(outcome)).text());
  }

  /** Connects it and picks "Count it as me": a machine whose sign-in is its owner's. */
  const connectMachine = (code: string) =>
    answerMachine(code, "connected", undefined, "owner");

  /** Connects it as the page offers it first: its sign-in counts as "Unnamed". */
  const connectAsUnnamed = (code: string) => answerMachine(code, "connected");

  /**
   * A folder with a `sudo` that only answers `sudo -n true`, and notes in
   * `asked` that it was. It asks for a password, unless `asksNothing`. As a
   * machine's whole path, it keeps `agent add` from this machine's own sudo.
   */
  async function standInSudo(asksNothing = false) {
    const folder = await mkdtemp(join(stack.folder, "sudo-"));
    await writeFile(
      join(folder, "sudo"),
      `#!/bin/sh\nprintf '%s\\n' "$*" >> "${folder}/asked"\nexit ${asksNothing ? 0 : 1}\n`,
    );
    await chmod(join(folder, "sudo"), 0o755);
    return folder;
  }

  /** Presses Allow for the agent that shows this code, with the first preset and what `fields` changes. Returns where that leads. */
  async function allowAgent(
    code: string,
    fields: Fields = {},
    browser = createBrowser(OWNER),
  ) {
    const question = await enterCode(code, browser);
    const { response } = await browser.submit(question, ">Allow<", fields);
    return response.headers.get("location") ?? "";
  }

  /**
   * An agent that's in, with a sign-in of its own: the only user on a machine
   * of its own, so it finds no sign-in of the owner's next to it. Every command
   * from there names it, as with the line in its app's settings.
   */
  async function createSignedInAgent(name: string, fields: Fields = {}) {
    const home = join(await mkdtemp(join(stack.folder, "boris-")), name);
    await mkdir(home);
    const machine = await createMachine({
      home,
      env: { PATH: await standInSudo() },
      agent: name,
    });
    const { exitCode, stdout, stderr } = await machine.addAgent(name, (code) =>
      allowAgent(code, fields),
    );
    if (exitCode !== 0) throw new Error(stderr + stdout);
    return machine;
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

  /** Enters something for a connector, and sends it: to connect it, or as its settings once it is. */
  async function saveSettings(
    browser: Browser,
    service: string,
    fields: Fields,
    path = `/connectors/${service}`,
  ) {
    const page = await (await browser.open(path)).text();
    if (page.includes(CHECK_ADDRESS)) {
      return connectInSteps(browser, path, fields);
    }
    if (service === "clerk")
      return browser.submit(path, 'name="developmentKey"', fields);
    const button = page.includes(">Save<") ? ">Save<" : ">Connect ";
    return browser.submit(path, button, fields);
  }

  /** Goes through the step about its address. Returns where the next one is, or a problem. */
  async function chooseAddress(
    browser: Browser,
    path: string,
    /** Without one, what's filled in already. */
    address: Fields = {},
  ) {
    const checked = await browser.submit(path, CHECK_ADDRESS, address);
    const next = checked.response.headers.get("location") ?? "";
    const page = await (await browser.open(next)).text();
    if (!page.includes(ACCEPT_ADDRESS)) return next;
    const { response } = await browser.submit(next, ACCEPT_ADDRESS);
    return response.headers.get("location") ?? "";
  }

  /** Goes through the steps of a service at home, as somebody does whose browser runs no script. */
  async function connectInSteps(
    browser: Browser,
    path: string,
    { address, ...rest }: Fields,
  ) {
    const next = await chooseAddress(browser, path, { address });
    const page = await (await browser.open(next)).text();
    const buttons = [BRING_KEY, SIGN_IN, OPEN_ITS_PAGE];
    const button = buttons.find((each) => page.includes(each));
    if (!button) throw new Error(`Nothing to press: ${visible(page)}`);
    return browser.submit(next, button, rest);
  }

  /** Presses Connect and returns where the browser is sent. At home, that's after the step about its address. */
  async function pressConnect(
    browser: Browser,
    label: string,
    button = `>Connect ${label}<`,
  ): Promise<URL> {
    let path = pageOf(label);
    let press = button;
    const page = await (await browser.open(path)).text();
    if (page.includes(CHECK_ADDRESS)) {
      // The address from before is filled in.
      path = await chooseAddress(browser, path);
      press = OPEN_ITS_PAGE;
      const next = await (await browser.open(path)).text();
      if (!next.includes(press)) return new URL(path, stack.app);
    }
    const { response } = await browser.submit(path, press);
    return new URL(response.headers.get("location") ?? "", stack.app);
  }

  /**
   * The browser comes back from a service's page. Returns what this app then
   * shows, in the tab where the user pressed Connect.
   */
  async function comeBack(
    browser: Browser,
    service: string,
    answer: Record<string, string>,
  ) {
    const query = new URLSearchParams(answer);
    const back = await browser.open(`/connectors/${service}/callback?${query}`);
    let page = back.headers.get("location") ?? "";
    if (page.startsWith("/connected?"))
      page = (await goOnFrom(browser, page)).page;
    return visible(await (await browser.open(page)).text());
  }

  /** Where the page that goes on by itself can lead. Its script picks one. */
  async function goOnFrom(browser: Browser, path: string) {
    const html = await (await browser.open(path)).text();
    const read = (name: string) => {
      const [, text = ""] =
        html.match(new RegExp(`\\\\"${name}\\\\":(\\\\"[^"]*")`)) ?? [];
      return String(JSON.parse(JSON.parse(`"${text}"`)));
    };
    return { html: visible(html), page: read("page"), next: read("next") };
  }

  /** Connects, or signs in again, as a user does. Returns what its page then says. */
  async function connect(
    browser: Browser,
    label: string,
    approve: (page: URL) => URL,
  ): Promise<string> {
    const before = await (await browser.open(pageOf(label))).text();
    const [again] = before.match(/>(?:Sign in|Connect) again</) ?? [];
    let next = await pressConnect(browser, label, again);
    // It stays here when something is wrong before the service's page.
    if (next.origin !== stack.app) {
      const { pathname, search } = approve(next);
      const back = await browser.open(pathname + search);
      next = new URL(back.headers.get("location") ?? "", stack.app);
    }
    const page = await browser.open(next.pathname + next.search);
    return visible(await page.text());
  }

  /** Deploys with a GitHub App that is installed, and connects the user to it. */
  async function setUpGithub(browser: Browser) {
    const { app, pem } = stack.github.register({ permissions: PERMISSIONS });
    app.isInstalled = true;
    await stack.deploy({ github: { appId: String(app.id), privateKey: pem } });
    await pressConnect(browser, "GitHub");
    return { app, pem };
  }

  /** Signs in on Linear's page, on a server that has a Linear app. */
  async function connectLinear(
    browser: Browser,
    options?: Parameters<typeof approve>[1],
  ) {
    const back = approve(await pressConnect(browser, "Linear"), options);
    return browser.open(back.pathname + back.search);
  }

  return {
    cli,
    enterCode,
    answerMachine,
    connectMachine,
    connectAsUnnamed,
    comeBack,
    goOnFrom,
    saveSettings,
    chooseAddress,
    pressConnect,
    connect,
    connectLinear,
    setUpGithub,
    createMachine,
    createSignedInMachine,
    createSignedInAgent,
    allowAgent,
    standInSudo,
    createBrowser,
    callMcp,
  };
}
