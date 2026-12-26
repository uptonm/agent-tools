import { isIPv4 } from "node:net";
import { type ServedConnector, ToolError } from "@agent-tools/internal";
import { createSonosClient, isSonosSpeaker, sonosAddress } from "./client";
import { readHousehold } from "./operations/household";
import { pickOne } from "./operations/pick-one";
import { isSonosService, soapAction, soapControlPath } from "./soap";
import { addressesIn } from "./subnet";

function target(path: string) {
  const [, player, service, action] =
    /^\/speaker\/([\w-]+)\/([A-Za-z][A-Za-z0-9]*)\/([A-Za-z][A-Za-z0-9]*)$/.exec(
      path,
    ) ?? [];
  if (!player || !service || !action || !isSonosService(service)) {
    throw new ToolError("invalid_input", "Invalid Sonos API action.");
  }
  return {
    player: Buffer.from(player, "base64url").toString(),
    service,
    action,
  };
}

const localAddress = (host: string) =>
  isIPv4(host) &&
  /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.)/.test(
    host,
  );

export const homeApi: NonNullable<ServedConnector["homeApi"]> = {
  isAt: isSonosSpeaker,
  pathOf: (path) => soapControlPath(target(path).service),
  async device({ subnet }, request, signal) {
    const { player, service, action } = target(request.path);
    if (
      request.method !== "POST" ||
      request.query ||
      request.headers?.soapaction !== soapAction(service, action).header ||
      request.effect !== (action.startsWith("Get") ? "read" : "write")
    ) {
      throw new ToolError("invalid_input", "Invalid Sonos API action.");
    }
    const { speakers } = await readHousehold(createSonosClient(subnet, signal));
    const byId = speakers.filter(
      ({ uuid }) => uuid.toLowerCase() === player.trim().toLowerCase(),
    );
    const speaker = byId.length
      ? pickOne("speaker", player, byId, ({ uuid }) => uuid, false)
      : pickOne(
          "speaker",
          player,
          speakers.filter(({ hidden }) => !hidden),
          ({ name }) => name,
          false,
        );
    const subnetHosts = subnet?.includes("/") ? addressesIn(subnet) : undefined;
    if (
      !(subnetHosts
        ? subnetHosts.includes(speaker.host)
        : localAddress(speaker.host))
    ) {
      throw new ToolError(
        "not_allowed",
        "The speaker is outside the connected Sonos network.",
      );
    }
    return { label: "Sonos", address: sonosAddress(speaker.host) };
  },
};
