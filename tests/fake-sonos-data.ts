/** What the fake household has, in the words of a real one. */

export const escapeXml = (text: string) =>
  text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

export interface Item {
  id: string;
  title: string;
  uri?: string;
  artist?: string;
  album?: string;
  upnpClass: string;
  duration?: string;
  /** Only favorites carry their own metadata. */
  metadata?: string;
  isContainer?: boolean;
}

const DIDL =
  '<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/">';

export function didl(items: Item[]): string {
  const entries = items.map((item) => {
    const tag = item.isContainer ? "container" : "item";
    const duration = item.duration ? ` duration="${item.duration}"` : "";
    const fields = [
      `<res protocolInfo="x:*:*:*"${duration}>${escapeXml(item.uri ?? "")}</res>`,
      `<dc:title>${escapeXml(item.title)}</dc:title>`,
      item.artist && `<dc:creator>${escapeXml(item.artist)}</dc:creator>`,
      item.album && `<upnp:album>${escapeXml(item.album)}</upnp:album>`,
      `<upnp:class>${item.upnpClass}</upnp:class>`,
      item.metadata && `<r:resMD>${escapeXml(item.metadata)}</r:resMD>`,
    ];
    return `<${tag} id="${escapeXml(item.id)}" parentID="x" restricted="true">${fields.filter(Boolean).join("")}</${tag}>`;
  });
  return `${DIDL}${entries.join("")}</DIDL-Lite>`;
}

const TRACK = "object.item.audioItem.musicTrack";

export const track = (id: string, title: string): Item => ({
  id,
  title,
  uri: `x-file-cifs://nas/Music/${encodeURIComponent(title)}.mp3?a=1&b=2`,
  artist: "Simon & Garfunkel",
  album: "Songs",
  upnpClass: TRACK,
  duration: "0:03:00",
});

const FAVORITE = "object.itemobject.item.sonos-favorite";

export const RADIO = {
  uri: "x-sonosapi-stream:s123?sid=254&flags=8224&sn=0",
  metadata:
    '<DIDL-Lite xmlns:upnp="u"><item id="F0"><upnp:class>object.item.audioItem.audioBroadcast</upnp:class></item></DIDL-Lite>',
};
export const ALBUM = {
  uri: "x-rincon-cpcontainer:1004206calbum%3a99?sid=204&flags=8300&sn=3",
  metadata:
    '<DIDL-Lite xmlns:upnp="u"><item id="1004206calbum%3a99"><upnp:class>object.container.album.musicAlbum</upnp:class></item></DIDL-Lite>',
};

export const makeFolders = (): Record<string, Item[]> => ({
  "FV:2": [
    { id: "FV:2/1", title: "Jazz & Blues", upnpClass: FAVORITE, ...RADIO },
    { id: "FV:2/2", title: "Best Album", upnpClass: FAVORITE, ...ALBUM },
    { id: "FV:2/3", title: "Shortcut", upnpClass: FAVORITE },
    { id: "FV:2/4", title: "Twin", upnpClass: FAVORITE, ...RADIO },
    { id: "FV:2/5", title: "twin", upnpClass: FAVORITE, ...RADIO },
  ],
  "SQ:": [
    {
      id: "SQ:7",
      title: "Dinner",
      uri: "file:///jffs/settings/savedqueues.rsq#7",
      upnpClass: "object.container.playlistContainer",
      isContainer: true,
    },
  ],
  "SQ:7": [track("SQ:7/1", "One"), track("SQ:7/2", "Two")],
  "A:ALBUM": [
    {
      id: "A:ALBUM/Abbey%20Road",
      title: "Abbey Road",
      uri: "x-rincon-playlist:RINCON_A#A:ALBUM/Abbey%20Road",
      upnpClass: "object.container.album.musicAlbum",
      isContainer: true,
    },
  ],
  "A:ALBUM/Abbey%20Road": [track("S://nas/1", "Something")],
  "A:TRACKS:some": [track("S://nas/1", "Something")],
});

export const ALARM_METADATA =
  '<DIDL-Lite><item id="a"><dc:title>Rise & "shine"</dc:title></item></DIDL-Lite>';

/** Can be deleted any number of times, for the test that makes each change twice. */
export const STEADY_ALARM = "7";

export const makeAlarms = () => [
  {
    ID: "7",
    StartTime: "07:00:00",
    Duration: "02:00:00",
    Recurrence: "WEEKDAYS",
    Enabled: "1",
    RoomUUID: "RINCON_A",
    ProgramURI: "x-rincon-buzzer:0",
    ProgramMetaData: ALARM_METADATA,
    PlayMode: "SHUFFLE",
    Volume: "25",
    IncludeLinkedZones: "0",
  },
];

/** Spotify is service 12 here. 3079 is account 7 of it. */
export const SERVICES = [
  { id: 12, name: "Spotify", auth: "AppLink", uri: "https://spotify.example" },
  {
    id: 204,
    name: "Apple Music",
    auth: "AppLink",
    uri: "https://apple.example",
  },
];
