import { z } from "zod";
import { escapeXml, parseXml } from "./xml";

/** Where each of a speaker's services listens. */
const PATHS = {
  AudioIn: "/AudioIn/Control",
  AVTransport: "/MediaRenderer/AVTransport/Control",
  ConnectionManager: "/MediaRenderer/ConnectionManager/Control",
  RenderingControl: "/MediaRenderer/RenderingControl/Control",
  GroupRenderingControl: "/MediaRenderer/GroupRenderingControl/Control",
  GroupManagement: "/GroupManagement/Control",
  HTControl: "/HTControl/Control",
  Queue: "/MediaRenderer/Queue/Control",
  QPlay: "/QPlay/Control",
  ContentDirectory: "/MediaServer/ContentDirectory/Control",
  ZoneGroupTopology: "/ZoneGroupTopology/Control",
  DeviceProperties: "/DeviceProperties/Control",
  AlarmClock: "/AlarmClock/Control",
  MusicServices: "/MusicServices/Control",
  SystemProperties: "/SystemProperties/Control",
  VirtualLineIn: "/MediaRenderer/VirtualLineIn/Control",
} as const;

export type SonosService = keyof typeof PATHS;
export type SoapArguments = Record<string, string | number | boolean>;

export const isSonosService = (name: string): name is SonosService =>
  Object.hasOwn(PATHS, name);

export const soapControlPath = (service: SonosService) => PATHS[service];

export function soapAction(service: SonosService, action: string) {
  const schema =
    service === "Queue"
      ? "sonos-com"
      : service === "QPlay"
        ? "tencent-com"
        : "upnp-org";
  const type = `urn:schemas-${schema}:service:${service}:1`;
  return { type, header: `"${type}#${action}"` };
}

/** These three can have several instances. A speaker only has number 0. */
const HAS_INSTANCES: ReadonlySet<SonosService> = new Set([
  "AVTransport",
  "RenderingControl",
  "GroupRenderingControl",
]);

const wireValue = (value: string | number | boolean) =>
  escapeXml(typeof value === "boolean" ? String(Number(value)) : String(value));

export function soapRequest(
  service: SonosService,
  action: string,
  args: SoapArguments,
  defaultInstance = true,
) {
  const { type, header } = soapAction(service, action);
  const all =
    defaultInstance && HAS_INSTANCES.has(service)
      ? { InstanceID: 0, ...args }
      : args;
  const body = Object.entries(all)
    .map(([name, value]) => `<${name}>${wireValue(value)}</${name}>`)
    .join("");
  return {
    path: PATHS[service],
    headers: {
      "content-type": 'text/xml; charset="utf-8"',
      soapaction: header,
    },
    body: `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:${action} xmlns:u="${type}">${body}</u:${action}></s:Body></s:Envelope>`,
  };
}

const answerSchema = z.object({
  Envelope: z.object({ Body: z.record(z.string(), z.unknown()) }),
});

/** The fields of an answer, or undefined when it isn't one. */
export function readAnswer(text: string, action: string): unknown {
  const parsed = answerSchema.safeParse(parseXml(text));
  if (!parsed.success) return undefined;
  const fields = parsed.data.Envelope.Body[`${action}Response`];
  // An answer without fields is an empty element, which reads as "".
  return fields === "" ? {} : fields;
}

const faultSchema = z.object({
  Envelope: z.object({
    Body: z.object({
      Fault: z.object({
        detail: z.object({ UPnPError: z.object({ errorCode: z.string() }) }),
      }),
    }),
  }),
});

const REASONS: Record<string, string> = {
  "402": "it doesn't accept these values",
  "701": "it can't do that with what's playing now",
  "702": "there is nothing to play",
  "704": "it can't play this format",
  "710": "what's playing now can't seek",
  "711": "that position doesn't exist",
  "712": "it doesn't have that play mode",
  "714": "it can't play this kind of file",
  "716": "it can't find that",
  "800":
    "it can't do that here. A grouped speaker leaves it to its coordinator, and some models don't have it",
};

/** Why a speaker refused, in words. */
export function explainFault(text: string): string {
  const parsed = faultSchema.safeParse(parseXml(text));
  if (!parsed.success) return "it didn't say why";
  const { errorCode } = parsed.data.Envelope.Body.Fault.detail.UPnPError;
  return `${REASONS[errorCode] ?? "it didn't say why"} (UPnP error ${errorCode})`;
}
