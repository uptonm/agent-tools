import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import type { ApiCall } from "@agent-tools/internal/api";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { change } from "../apps/mcp/access/permissions";
import { standard } from "../apps/mcp/access/presets";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";
import { accessTo, GOOGLE_CLIENT } from "./fake-google-sign-in";
import { callAs } from "./mcp-caller";

const google = connectors.find(({ service }) => service === "google");
if (!google) throw new Error("Google is missing.");
const generated = await loadApi(google);
if (!generated) throw new Error("Google API tools are missing.");

function callFor(path: string, method: ApiCall["method"] = "GET") {
  const call = generated?.api.calls.find(
    (call) => call.path === path && call.method === method,
  );
  if (!call) throw new Error(`No API call for ${method} ${path}.`);
  return call;
}

test("Google API tools stay Off, then run and hide secrets", async () => {
  const stack = await startInProcess();
  const token = accessTo();
  const original = globalThis.fetch;
  let sends = 0;
  globalThis.fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.host !== "gmail.googleapis.com") return original(input, init);
      expect(new Headers(init?.headers).get("authorization")).toBe(
        `Bearer ${token}`,
      );
      expect(init?.redirect).toBe("manual");
      sends++;
      return Response.json({
        historyId: "2",
        history: [{ id: "1", note: "An invented change" }],
        privateKey: "fixture-only-private",
        token,
      });
    },
    original,
  );
  process.env.GOOGLE_CLIENT_ID = GOOGLE_CLIENT.clientId;
  process.env.GOOGLE_CLIENT_SECRET = GOOGLE_CLIENT.clientSecret;
  try {
    const app = await import("../apps/mcp/db/agents");
    const { saveConnection } = await import("../apps/mcp/db/connections");
    await saveConnection(OWNER, "google", { accessToken: token });
    const clientId = "google-api-test";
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

    const history = callFor("/gmail/v1/users/{userId}/history");
    const input = { userId: "me", startHistoryId: "1" };
    expect((await callAs(await caller(), history.name, input)).isError).toBe(
      true,
    );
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

    const success = await callAs(await caller(), history.name, input);
    expect(success.isError).not.toBe(true);
    expect(success.text).toContain("An invented change");
    expect(success.text).not.toContain("fixture-only-private");
    expect(success.text).not.toContain(token);
  } finally {
    globalThis.fetch = original;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    await stack.stop();
  }
}, 60_000);
