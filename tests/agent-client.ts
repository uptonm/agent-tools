import {
  Client,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
  type StoredOAuthClientInformation,
  type StoredOAuthTokens,
  StreamableHTTPClientTransport,
  type VersionNegotiationMode,
} from "@modelcontextprotocol/client";
import { OWNER } from "./fake-clerk";
import type { LocalStack } from "./local-stack";

/** The address in the app's settings. It's what agents are told to use. */
const PUBLIC = "https://tools.example.com";
export const MCP_ADDRESS = `${PUBLIC}/api/mcp`;
/** Where Muse gets the approval. Seen in the logs of several servers. */
export const MUSE_CALLBACK = "https://agent.meta.ai/api/hatch/oauth/callback";

interface Options {
  name?: string;
  callback?: string;
  /** The document that describes the agent. Without one, it registers. */
  document?: string;
  /** Muse still speaks 2025-06-18, which begins with `initialize`. */
  protocol?: VersionNegotiationMode;
}

/** A cloud agent: the MCP SDK's own client, which does all of the sign-in itself. */
export function createAgent(
  stack: LocalStack,
  {
    name = "Muse",
    callback = MUSE_CALLBACK,
    document,
    protocol = "auto",
  }: Options = {},
) {
  let registration: StoredOAuthClientInformation | undefined;
  let tokens: StoredOAuthTokens | undefined;
  let discovered: OAuthDiscoveryState | undefined;
  let verifier = "";
  let page: URL | undefined;
  /** Every address it asked, in order. */
  const asked: string[] = [];
  /** Of each instance of Clerk that the app has had. The older ones still answer. */
  const certificates = new Set<string>();

  const provider: OAuthClientProvider = {
    redirectUrl: callback,
    clientMetadataUrl: document,
    clientMetadata: {
      client_name: name,
      redirect_uris: [callback],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    state: () => "state-of-the-agent",
    clientInformation: () => registration,
    saveClientInformation(value) {
      registration = value;
    },
    tokens: () => tokens,
    saveTokens(value) {
      tokens = value;
    },
    discoveryState: () => discovered,
    saveDiscoveryState(value) {
      discovered = value;
    },
    redirectToAuthorization(url) {
      page = url;
    },
    saveCodeVerifier(value) {
      verifier = value;
    },
    codeVerifier: () => verifier,
  };

  /** The app runs on localhost here, and the fake Clerk has a certificate of its own. */
  function reach(input: string | URL, init?: RequestInit) {
    const url = String(input);
    asked.push(url);
    certificates.add(stack.clerk.certificate);
    return fetch(url.replace(PUBLIC, stack.app), {
      ...init,
      tls: { ca: [...certificates].map((path) => Bun.file(path)) },
    });
  }

  const newTransport = () =>
    new StreamableHTTPClientTransport(new URL(MCP_ADDRESS), {
      authProvider: provider,
      fetch: reach,
    });

  async function connect(transport = newTransport()) {
    const client = new Client(
      { name, version: "0.0.0" },
      { versionNegotiation: { mode: protocol } },
    );
    await client.connect(transport);
    return client;
  }

  /** The owner, or somebody else, answers on Clerk's page. Returns what the agent is sent back with. */
  async function answerPage(answer: "Allow" | "Deny", userId = OWNER) {
    if (!page) throw new Error("The agent didn't ask to sign in.");
    const open = (url: string, init?: RequestInit) =>
      fetch(url, {
        redirect: "manual",
        ...init,
        headers: { cookie: stack.clerk.sessionCookies(userId).join("; ") },
        tls: { ca: Bun.file(stack.clerk.certificate) },
      });
    const sent = await open(page.href);
    const consent = sent.headers.get("location") ?? "";
    const shown = await (await open(consent)).text();
    const body = new FormData();
    body.set("consented", String(answer === "Allow"));
    const back = await open(consent, { method: "POST", body });
    const location = new URL(back.headers.get("location") ?? "");
    return { shown, location };
  }

  return {
    asked,
    connect,
    answerPage,
    /** Goes all the way: is sent away, gets the owner's approval and comes back with it. */
    async signIn(userId?: string) {
      const transport = newTransport();
      const first = await connect(transport).then(
        () => undefined,
        (error: Error) => error,
      );
      const { shown, location } = await answerPage("Allow", userId);
      await transport.finishAuth(location.searchParams);
      return { first, shown, location };
    },
    async call(tool: string, input: Record<string, unknown> = {}) {
      const client = await connect();
      const { isError, content } = await client.callTool({
        name: tool,
        arguments: input,
      });
      const [first] = content as { text: string }[];
      return { isError, text: first?.text ?? "" };
    },
    async toolNames() {
      const { tools } = await (await connect()).listTools();
      return tools.map((tool) => tool.name);
    },
    get clientId() {
      return registration?.client_id ?? "";
    },
    get page() {
      return page;
    },
    get tokens() {
      if (!tokens) throw new Error("Not signed in.");
      return tokens;
    },
    /** As after a day, or with a token from somewhere else. */
    useToken(accessToken: string) {
      if (tokens) tokens = { ...tokens, access_token: accessToken };
    },
    forgetTokens() {
      tokens = undefined;
    },
  };
}
