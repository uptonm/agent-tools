import { expect, test } from "bun:test";
import { apiTool } from "@agent-tools/api-tools";
import { setHomeApiTransport } from "@agent-tools/internal/home-api-sender";
import { answer } from "../apps/cli/serve/answer";
import { sonos } from "../packages/sonos";
import { api } from "../packages/sonos/api";
import { soapRequest } from "../packages/sonos/soap";
import { FAKE_SUBNET, startFakeSonos } from "./fake-sonos";
import { HIDE_ME } from "./hide-me";
import { checkLocalApi } from "./local-api-case";

test("Sonos hides opaque speaker configuration in the approval", () => {
  const call = api.calls.find(
    ({ path }) => path === "/soap/DeviceProperties/SetZoneAttributes",
  );
  if (!call) throw new Error("Expected the generated Sonos tool.");
  const tool = apiTool(api, sonos.label, call);
  const input = {
    speaker: "Kitchen",
    DesiredZoneName: "New name",
    DesiredIcon: "living",
    DesiredConfiguration: HIDE_ME,
    confirm: true,
  };
  expect(
    call.inputs.find(({ name }) => name === "DesiredConfiguration")?.secret,
  ).toBe(true);
  const details = tool.apiDetails?.requestOf(input);
  expect(details).toContain("New name");
  expect(details).toContain("[hidden,");
  expect(details).not.toContain(HIDE_ME);
});

test("Sonos keeps open-ended setup out and treats supplied media links as private inputs", () => {
  for (const path of [
    "/soap/DeviceProperties/EnterConfigMode",
    "/soap/ZoneGroupTopology/BeginSoftwareUpdate",
    "/soap/SystemProperties/GetString",
  ]) {
    expect(api.leftOut).toContainEqual({ method: "POST", path });
  }
  const autoplay = api.calls.find(
    ({ path }) => path === "/soap/AVTransport/StartAutoplay",
  );
  expect(autoplay?.group).toBe("sonos/media-links");
  expect(
    autoplay?.inputs.find(({ name }) => name === "ProgramURI")?.secret,
  ).toBe(true);
  expect(
    api.config.groups.find(({ name }) => name === autoplay?.group)?.mostIs,
  ).toBe("ask");
});

test("a Sonos API read uses SOAP and a speaker selected by ID at home", async () => {
  const fake = startFakeSonos();
  try {
    const soap = soapRequest("AVTransport", "GetCurrentTransportActions", {});
    const address = Buffer.from(fake.office.host).toString("base64url");
    const rejected = await answer(
      {
        kind: "api",
        userId: "owner",
        service: "sonos",
        saved: { subnet: FAKE_SUBNET },
        method: "POST",
        path: `/speaker/${address}/AVTransport/GetCurrentTransportActions`,
        query: "",
        headers: soap.headers,
        body: soap.body,
        effect: "read",
      },
      async () => [],
      [],
    );
    expect(rejected.result).toMatchObject({
      ok: false,
      error: {
        code: "not_found",
        message: `No speaker "${fake.office.host}".`,
      },
    });

    const result = await checkLocalApi(
      sonos,
      { subnet: FAKE_SUBNET },
      { method: "POST", path: "/soap/AVTransport/GetCurrentTransportActions" },
      { speaker: "RINCON_B", InstanceID: 0 },
    );
    expect(result.isError).not.toBe(true);
    expect(result.text).toContain("Play,Pause,Stop");
    expect(
      fake.household.calls.filter(
        ({ action }) => action === "GetCurrentTransportActions",
      ),
    ).toEqual([
      {
        room: "Office",
        action: "GetCurrentTransportActions",
        args: { InstanceID: "0" },
      },
    ]);
  } finally {
    await fake.stop();
  }
}, 60_000);

test("an oversized Sonos fault still fails the write", async () => {
  setHomeApiTransport(async () => ({
    status: 500,
    contentType: "text/xml",
    body: "",
    cut: true,
    bytes: 2_000_001,
  }));
  await expect(
    api.send(
      {
        method: "POST",
        path: "/soap/DeviceProperties/SetLEDState",
        query: new URLSearchParams({ speaker: "Kitchen" }),
        body: '{"DesiredLEDState":"Off"}',
      },
      { userId: "owner", keys: { read: async () => ({}) } },
    ),
  ).rejects.toThrow("Sonos refused SetLEDState");
});
