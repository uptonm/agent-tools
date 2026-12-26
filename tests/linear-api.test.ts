import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import type { ApiCall } from "@agent-tools/internal/api";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { LINEAR_APP } from "./fake-linear-sign-in";
import { callAs } from "./mcp-caller";

const linear = connectors.find(({ service }) => service === "linear");
if (!linear) throw new Error("Linear is missing.");
const generated = await loadApi(linear);
if (!generated) throw new Error("Linear API tools are missing.");

const TOKEN = "lin_oauth_linear-api-test";

function callFor(path: string, method: ApiCall["method"] = "GET") {
  const call = generated?.api.calls.find(
    (call) => call.path === path && call.method === method,
  );
  if (!call) throw new Error(`No API call for ${method} ${path}.`);
  return call;
}

test("Linear API tools stay Off, then run through GraphQL and hide secrets", async () => {
  const stack = await startInProcess();
  const original = globalThis.fetch;
  let sends = 0;
  let notificationSends = 0;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.host !== "api.linear.app") return original(input, init);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        `Bearer ${TOKEN}`,
      );
      expect(init?.redirect).toBe("manual");
      sends++;
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        query?: string;
        variables?: Record<string, unknown>;
      };
      if (body.query?.includes("comments(")) {
        expect(body.variables).toEqual({
          first: 1,
          includeArchived: false,
          filter: {},
        });
        return Response.json({ data: { comments: { nodes: [] } } });
      }
      if (body.query?.includes("pushSubscriptionTest")) {
        notificationSends++;
        return new Response(null, { status: 503 });
      }
      expect(body.query).toContain("organization");
      return Response.json({
        data: {
          organization: {
            name: "Example",
            secret: "fixture-only-private",
            token: TOKEN,
          },
        },
      });
    },
    original,
  );
  process.env.LINEAR_CLIENT_ID = LINEAR_APP.clientId;
  process.env.LINEAR_CLIENT_SECRET = LINEAR_APP.clientSecret;
  try {
    const app = await import("../apps/mcp/db/agents");
    const { saveConnection } = await import("../apps/mcp/db/connections");
    await saveConnection(OWNER, "linear", { accessToken: TOKEN });
    const clientId = "linear-api-test";
    await app.addAgent(OWNER, {
      clientId,
      name: "Muse",
      returnsTo: "https://agent.example",
    });
    const id = (
      await stack.database.query("select id from agents where client_id = $1", [
        clientId,
      ])
    ).rows[0].id as string;
    await app.allowAgent(OWNER, id, standard());
    await app.setToolList(OWNER, id, "all");
    const caller = async () => {
      const agent = await app.findAgent(OWNER, id);
      if (!agent) throw new Error("Expected the test agent.");
      return agent;
    };

    const org = callFor("/query/organization");
    expect((await callAs(await caller(), org.name, {})).isError).toBe(true);
    expect(sends).toBe(0);

    const allowed = change(
      standard(),
      ...generated.api.config.groups.map(
        ({ name }) =>
          ({
            group: name,
            setting: {
              reads: "allow",
              writes: "allow",
              upTo: generated.api.update,
            },
          }) as const,
      ),
    );
    await app.resetPermissions(OWNER, id, allowed);

    const success = await callAs(await caller(), org.name, {});
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain("Example");
    expect(success.text).not.toContain("fixture-only-private");
    expect(success.text).not.toContain(TOKEN);

    const comments = callFor("/query/comments");
    const page = await callAs(await caller(), comments.name, {
      first: 1,
      includeArchived: false,
      filter: "{}",
    });
    expect(page.isError).not.toBe(true);
    expect(page.text).toContain("comments");

    const notify = callFor("/query/pushSubscriptionTest");
    expect(notify.effect).toBe("write");
    expect((await callAs(await caller(), notify.name, {})).isError).toBe(true);
    expect(notificationSends).toBe(0);
    const failed = await callAs(await caller(), notify.name, { confirm: true });
    expect(failed.isError).toBe(true);
    expect(notificationSends).toBe(1);
  } finally {
    globalThis.fetch = original;
    delete process.env.LINEAR_CLIENT_ID;
    delete process.env.LINEAR_CLIENT_SECRET;
    await stack.stop();
  }
}, 60_000);
