import {
  didl,
  escapeXml,
  type Item,
  makeAlarms,
  makeFolders,
  SERVICES,
  STEADY_ALARM,
  track,
} from "./fake-sonos-data";
import { FakeSpeaker, Refusal } from "./fake-sonos-speaker";

/**
 * Stands in for a Sonos household, on loopback addresses that only this
 * machine can reach: a kitchen, an office that follows it, and a living room
 * with a stereo pair. Its refusals have the codes real speakers send.
 */
export const FAKE_SUBNET = "127.77.0.0/29";
const PORT = 1400;

export interface SoapCall {
  room: string;
  action: string;
  args: Record<string, string>;
}

const unescapeXml = (text: string) =>
  text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");

/** Strict on purpose: an unescaped value isn't found. */
function readArguments(body: string, action: string) {
  const inside = body.split(`<u:${action} `)[1]?.split(`</u:${action}>`)[0];
  if (inside === undefined) throw new Refusal(402);
  const args: Record<string, string> = {};
  for (const [, name = "", value = ""] of inside.matchAll(
    /<(\w+)>([^<]*)<\/\1>/g,
  )) {
    if (/&(?!(amp|lt|gt|quot|apos);)/.test(value)) throw new Refusal(402);
    args[name] = unescapeXml(value);
  }
  return args;
}

const xml = (text: string, status = 200) =>
  new Response(text, { status, headers: { "content-type": "text/xml" } });

const envelope = (inside: string) =>
  `<?xml version="1.0"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body>${inside}</s:Body></s:Envelope>`;

const fault = (code: number) =>
  xml(
    envelope(
      `<s:Fault><faultcode>s:Client</faultcode><faultstring>UPnPError</faultstring><detail><UPnPError xmlns="urn:schemas-upnp-org:control-1-0"><errorCode>${code}</errorCode></UPnPError></detail></s:Fault>`,
    ),
    500,
  );

export function startFakeSonos() {
  const speakers = [
    new FakeSpeaker("RINCON_A", "Kitchen", "127.77.0.2"),
    new FakeSpeaker("RINCON_B", "Office", "127.77.0.3"),
    new FakeSpeaker("RINCON_C", "Living Room", "127.77.0.4"),
    new FakeSpeaker("RINCON_D", "Living Room", "127.77.0.5"),
  ] as const;
  const [kitchen, office, livingRoom, hidden] = speakers;
  office.follow(kitchen);
  hidden.follow(livingRoom);
  hidden.hidden = true;
  livingRoom.eq = { NightMode: "0", DialogLevel: "1" };
  kitchen.queue = [track("Q:0/1", "Mrs. Robinson"), track("Q:0/2", "<Boxer>")];
  kitchen.uri = "x-rincon-queue:RINCON_A#0";
  kitchen.track = 2;
  kitchen.position = "0:01:05";
  kitchen.state = "PLAYING";

  const household = {
    folders: makeFolders(),
    alarms: makeAlarms(),
    /** Service types: 12 * 256 + 7 is Spotify's account 7. */
    accounts: ["519", "3079"],
    calls: [] as SoapCall[],
    /** Refuse these actions, by room or everywhere. */
    refuse: new Map<string, number>(),
    /** Refuse the next of these actions, and only that one. */
    refuseOnce: new Map<string, number>(),
  };

  function topology() {
    const leaders = speakers.filter((each) => each.leader === each);
    const groups = leaders.map((leader) => {
      const members = speakers
        .filter((each) => each.leader === leader)
        .map(
          (each) =>
            `<ZoneGroupMember UUID="${each.uuid}" Location="http://${each.host}:${PORT}/xml/device_description.xml" ZoneName="${each.name}"${each.hidden ? ' Invisible="1"' : ""}/>`,
        );
      return `<ZoneGroup Coordinator="${leader.uuid}" ID="${leader.uuid}:1">${members.join("")}</ZoneGroup>`;
    });
    return `<ZoneGroupState><ZoneGroups>${groups.join("")}</ZoneGroups><VanishedDevices></VanishedDevices></ZoneGroupState>`;
  }

  function browse(speaker: FakeSpeaker, args: Record<string, string>) {
    const folder = args.ObjectID ?? "";
    const items: Item[] | undefined =
      folder === "Q:0" ? speaker.queue : household.folders[folder];
    if (!items) throw new Refusal(701);
    const start = Number(args.StartingIndex);
    const page = items.slice(start, start + Number(args.RequestedCount));
    return {
      Result: didl(page),
      NumberReturned: page.length,
      TotalMatches: items.length,
      UpdateID: 1,
    };
  }

  function answerForHousehold(
    speaker: FakeSpeaker,
    action: string,
    args: Record<string, string>,
  ): Record<string, string | number> | undefined {
    switch (action) {
      case "GetZoneGroupState":
        return { ZoneGroupState: topology() };
      case "Browse":
        return browse(speaker, args);
      case "ListAlarms": {
        const alarms = household.alarms.map((alarm) => {
          const attributes = Object.entries(alarm).map(
            ([name, value]) => `${name}="${escapeXml(value)}"`,
          );
          return `<Alarm ${attributes.join(" ")}/>`;
        });
        return {
          CurrentAlarmList: `<Alarms>${alarms.join("")}</Alarms>`,
          CurrentAlarmListVersion: "RINCON_A:1",
        };
      }
      case "UpdateAlarm": {
        const { StartLocalTime = "", ...rest } = args;
        const index = household.alarms.findIndex(({ ID }) => ID === args.ID);
        if (index < 0) throw new Refusal(803);
        household.alarms[index] = {
          ...rest,
          StartTime: StartLocalTime,
        } as (typeof household.alarms)[number];
        return {};
      }
      case "CreateAlarm": {
        const { StartLocalTime = "", ...rest } = args;
        const ID = String(100 + household.alarms.length);
        household.alarms.push({
          ID,
          ...rest,
          StartTime: StartLocalTime,
        } as (typeof household.alarms)[number]);
        return { AssignedID: ID };
      }
      case "DestroyAlarm": {
        const index = household.alarms.findIndex(({ ID }) => ID === args.ID);
        if (index < 0) throw new Refusal(803);
        if (args.ID !== STEADY_ALARM) household.alarms.splice(index, 1);
        return {};
      }
      case "ListAvailableServices": {
        const services = SERVICES.map(
          ({ id, name, auth, uri }) =>
            `<Service Id="${id}" Name="${name}" Version="1.1" Uri="${uri}" SecureUri="${uri}"><Policy Auth="${auth}" PollInterval="30"/></Service>`,
        );
        return {
          AvailableServiceDescriptorList: `<Services SchemaVersion="1">${services.join("")}</Services>`,
          AvailableServiceTypeList: household.accounts.join(","),
          AvailableServiceListVersion: "RINCON_A:1",
        };
      }
      case "SaveQueue":
        household.folders["SQ:"]?.push({
          id: "SQ:8",
          title: args.Title ?? "",
          upnpClass: "object.container.playlistContainer",
          isContainer: true,
        });
        return { AssignedObjectID: "SQ:8" };
      default:
        return undefined;
    }
  }

  const serve = (speaker: FakeSpeaker) =>
    Bun.serve({
      hostname: speaker.host,
      port: PORT,
      async fetch(request) {
        const { pathname } = new URL(request.url);
        if (pathname === "/xml/device_description.xml") {
          return xml(
            `<?xml version="1.0"?>\n<root xmlns="urn:schemas-upnp-org:device-1-0">\n<device><manufacturer>Sonos, Inc.</manufacturer><modelName>Sonos One</modelName><modelNumber>S18</modelNumber></device>\n</root>`,
          );
        }
        const [, service = "", action = ""] =
          request.headers
            .get("soapaction")
            ?.match(/^"urn:schemas-upnp-org:service:(\w+):1#(\w+)"$/) ?? [];
        if (!pathname.endsWith(`/${service}/Control`)) return fault(401);
        try {
          const args = readArguments(await request.text(), action);
          household.calls.push({ room: speaker.name, action, args });
          const once = household.refuseOnce.get(action);
          household.refuseOnce.delete(action);
          const refusal =
            once ??
            household.refuse.get(`${speaker.name} ${action}`) ??
            household.refuse.get(action);
          if (refusal) throw new Refusal(refusal);
          const answer =
            answerForHousehold(speaker, action, args) ??
            speaker.answer(action, args, speakers);
          const fields = Object.entries(answer).map(
            ([name, value]) => `<${name}>${escapeXml(String(value))}</${name}>`,
          );
          return xml(
            envelope(
              `<u:${action}Response xmlns:u="urn:schemas-upnp-org:service:${service}:1">${fields.join("")}</u:${action}Response>`,
            ),
          );
        } catch (error) {
          if (error instanceof Refusal) return fault(error.code);
          throw error;
        }
      },
    });

  const servers = speakers.map(serve);
  return {
    household,
    kitchen,
    office,
    livingRoom,
    /** What was asked since the last look, without the questions. */
    takeChanges(): SoapCall[] {
      const calls = household.calls.splice(0);
      return calls.filter(({ action }) => !/^(Get|List|Browse)/.test(action));
    },
    async stop() {
      await Promise.all(servers.map((server) => server.stop(true)));
    },
  };
}
