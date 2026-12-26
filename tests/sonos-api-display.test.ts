import { expect, test } from "bun:test";
import { loadApi } from "../apps/mcp/access/api-catalog";
import { sonos } from "../packages/sonos";
import { startInProcess } from "./app-in-process";
import { OWNER } from "./fake-clerk";

test("Sonos shows the media destination in Approvals and Activity", async () => {
  const loaded = await loadApi(sonos);
  const tool = loaded?.byName.get("sonos_api_avtransport_start_autoplay");
  const create = loaded?.byName.get(
    "sonos_api_content_directory_create_object",
  );
  if (!tool || !create) throw new Error("Expected the generated media tools.");
  const input = {
    speaker: "Test speaker",
    InstanceID: 0,
    ProgramURI:
      "https://fixture-login:fixture-pin@media.example.invalid:8443/recording?one=fixture-one&two=fixture-two",
    ProgramMetaData: "",
    Volume: 10,
    IncludeLinkedZones: false,
    ResetVolumeAfter: false,
    confirm: true,
  };
  const address =
    "https://[hidden]@media.example.invalid:8443/recording?one=[hidden]&two=[hidden]";
  expect(create.fromApi).toMatchObject({
    group: "sonos/media-links",
    mostIs: "ask",
  });
  expect(create.careful).toBe(tool.careful);
  expect(
    create.inputForApproval?.(
      "Elements",
      `<item><res>${input.ProgramURI.replace("&", "&amp;")}</res></item>`,
    ),
  ).toBe(address);
  // A link that can't be shown still counts, so the owner sees how many there are.
  const several = loaded?.byName.get(
    "sonos_api_avtransport_add_multiple_uris_to_queue",
  );
  expect(
    several?.inputForApproval?.(
      "EnqueuedURIs",
      "https://media.example.invalid/one x-other:two",
    ),
  ).toBe("https://media.example.invalid/one\n[hidden]");
  expect(
    create.inputForApproval?.(
      "Elements",
      "<item><res>https://media.example.invalid/one</res><res>x-other:two</res></item>",
    ),
  ).toBe("https://media.example.invalid/one\n[hidden]");
  const { exactCall } = await import("../apps/mcp/approvals/exact-call");
  expect(
    exactCall({ service: "sonos", input, question: undefined }, tool).input
      .ProgramURI,
  ).toBe(address);
  expect(tool.apiDetails?.requestOf(input)).toContain(address);
  expect(tool.apiDetails?.requestOf(input)).not.toMatch(
    /fixture-(?:login|pin|one|two)/,
  );

  const stack = await startInProcess();
  try {
    const { addAgent, allowAgent, findAgent } = await import(
      "../apps/mcp/db/agents"
    );
    const { standard } = await import("../apps/mcp/access/presets");
    const { logged } = await import("../apps/mcp/calls/log-call");
    await addAgent(OWNER, {
      clientId: "sonos-log",
      name: "Test agent",
      returnsTo: "https://agent.example.invalid",
    });
    const { rows } = await stack.database.query<{ id: string }>(
      "select id from agents",
    );
    const agentId = rows[0]?.id;
    if (!agentId) throw new Error("Expected the test agent.");
    await allowAgent(OWNER, agentId, standard());
    const caller = await findAgent(OWNER, agentId);
    if (!caller) throw new Error("Expected the allowed agent.");
    await logged(caller, "mcp", tool.name, input, async () => ({
      result: { ok: true, output: {} },
    }));
    const activity = await stack.database.query<{ input: unknown }>(
      "select input from activity where tool = $1",
      [tool.name],
    );
    expect(activity.rows[0]?.input).toMatchObject({ ProgramURI: address });
  } finally {
    await stack.stop();
  }
}, 60_000);
