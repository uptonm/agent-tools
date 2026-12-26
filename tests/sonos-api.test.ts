import { expect, test } from "bun:test";
import { answer } from "../apps/cli/serve/answer";
import { sonos } from "../packages/sonos";
import { soapRequest } from "../packages/sonos/soap";
import { FAKE_SUBNET, startFakeSonos } from "./fake-sonos";
import { checkLocalApi } from "./local-api-case";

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
      error: { code: "not_found" },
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
