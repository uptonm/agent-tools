import type { Description } from "../didl";

interface Known {
  /** Set when what was given is short for something else. */
  uri?: string;
  id: string;
  title?: string;
  parent?: string;
  upnpClass: string;
  /** The number of the music service's account type. None for the household's own music. */
  service?: number;
}

const TRACK = "object.item.audioItem.musicTrack";
const ALBUM = "object.item.audioItem.musicAlbum";
const PLAYLIST = "object.container.playlistContainer";
const RADIO = {
  id: "10092020_xxx_xxxx",
  title: "Radio station",
  upnpClass: "object.item.audioItem.audioBroadcast",
};
const DEEZER = 519;
const SOUNDCLOUD = 40967;
const APPLE = 52231;

/** What each part of the music library holds. */
const LIBRARY_CLASSES: Record<string, string> = {
  "A:ALBUMS": ALBUM,
  "A:TRACKS": TRACK,
  "A:ALBUMARTIST": "object.item.audioItem.musicArtist",
  "A:GENRE": "object.container.genre.musicGenre",
  "A:COMPOSER": "object.container.person.composer",
};

const spaces = (text: string) => text.replaceAll(" ", "%20");
const encoded = (text: string) => text.replaceAll(":", "%3a");
const plain = (text: string) => text.replaceAll("%20", " ");

function deezer(kind: string, id: string): Known {
  switch (kind) {
    case "album":
      return {
        uri: `x-rincon-cpcontainer:1004006calbum-${id}?sid=2&flags=108&sn=23`,
        id: `1004006calbum-${id}`,
        upnpClass: "object.container.album.musicAlbum.#HERO",
        service: DEEZER,
      };
    case "artistTopTracks":
      return {
        uri: `x-rincon-cpcontainer:10fe206ctracks-artist-${id}?sid=2&flags=8300&sn=23`,
        id: `10fe206ctracks-artist-${id}`,
        upnpClass: "object.container.#DEFAULT",
        service: DEEZER,
      };
    case "playlist":
      return {
        uri: `x-rincon-cpcontainer:1006006cplaylist_spotify:playlist-${id}?sid=2&flags=108&sn=23`,
        id: `1006006cplaylist_spotify%3aplaylist-${id}`,
        upnpClass: `${PLAYLIST}.#DEFAULT`,
        service: DEEZER,
      };
    default:
      return {
        uri: `x-sonos-http:tr:${id}.mp3?sid=2&flags=8224&sn=23`,
        id: `10032020tr%3a${id}`,
        upnpClass: `${TRACK}.#DEFAULT`,
        service: DEEZER,
      };
  }
}

function apple(kind: string, id: string): Known {
  const shared = { title: "", service: APPLE };
  if (kind.endsWith("album")) {
    return {
      ...shared,
      uri: `x-rincon-cpcontainer:1004206c${kind}:${id}?sid=204`,
      id: `1004206c${kind}%3a${id}`,
      parent: "00020000album%3a",
      upnpClass: ALBUM,
    };
  }
  if (kind.endsWith("playlist")) {
    return {
      ...shared,
      uri: `x-rincon-cpcontainer:1006206c${kind}:${id}?sid=204`,
      id: `1006206c${kind}%3a${id}`,
      parent: "00020000playlist%3a",
      upnpClass: PLAYLIST,
    };
  }
  const label = kind === "librarytrack" ? kind : "song";
  return {
    ...shared,
    uri: `x-sonos-http:${label}:${id}.mp4?sid=204`,
    id: `10032020${label}%3a${id}`,
    parent: "1004206calbum%3a",
    upnpClass: TRACK,
  };
}

/** A full URI plays as it was given: it already names the right account. */
const asGiven = ({ uri: _, ...known }: Known): Known => known;

type Rule = [pattern: RegExp, know: (first: string, second: string) => Known];

/** The first match counts. */
const RULES: Rule[] = [
  [
    /^x-file-cifs:(.*?([^/]*?)(?:\.\w{3,4})?)$/,
    (path, title) => ({
      id: `S:${spaces(path)}`,
      title: plain(title),
      parent: "A:TRACKS",
      upnpClass: TRACK,
    }),
  ],
  [
    /^(?:file:\/\/\/jffs\/settings\/savedqueues\.rsq#|sonos:playlist:)(\d+)$/,
    (number) => ({
      uri: `file:///jffs/settings/savedqueues.rsq#${number}`,
      id: `SQ:${number}`,
      upnpClass: PLAYLIST,
    }),
  ],
  [
    /^x-rincon-playlist:.*#(.*)\/(.*)$/,
    (parent, title) => ({
      id: `${parent}/${spaces(title)}`,
      title: plain(title),
      parent,
      upnpClass: LIBRARY_CLASSES[parent] ?? "",
    }),
  ],
  [/^x-sonosapi-stream:/, () => RADIO],
  [
    /^radio:(s\d+)$/,
    (station) => ({
      ...RADIO,
      uri: `x-sonosapi-stream:${station}?sid=254&flags=8224&sn=0`,
    }),
  ],
  // Amazon Music.
  [
    /^x-rincon-cpcontainer:(1006206ccatalog.*)$/,
    (id) => ({ id: encoded(id), upnpClass: PLAYLIST }),
  ],
  [
    /^x-rincon-cpcontainer:1004206c((?:library)?album):([.\w]+)(?:\?|$)/,
    (kind, id) => asGiven(apple(kind, id)),
  ],
  [
    /^x-rincon-cpcontainer:1006206c((?:library)?playlist):([.\w]+)(?:\?|$)/,
    (kind, id) => asGiven(apple(kind, id)),
  ],
  [
    /^x-sonos-http:(librarytrack|song):([.\w]+)\.mp4\?.*sid=204/,
    (kind, id) => asGiven(apple(kind, id)),
  ],
  [/^apple:((?:library)?(?:album|playlist|track)|song):([.\w]+)$/, apple],
  [
    /^x-rincon-cpcontainer:(100d206cuser-fav.*)$/,
    (id) => ({
      id: encoded(id),
      upnpClass: "object.container.albumList",
      service: SOUNDCLOUD,
    }),
  ],
  [
    /^x-rincon-cpcontainer:(1006206cplaylist.*)$/,
    (id) => ({
      id: encoded(id),
      upnpClass: PLAYLIST,
      service: SOUNDCLOUD,
    }),
  ],
  [
    /^x-rincon-cpcontainer:1004006calbum-(\d+)/,
    (id) => asGiven(deezer("album", id)),
  ],
  [
    /^x-rincon-cpcontainer:10fe206ctracks-artist-(\d+)/,
    (id) => asGiven(deezer("artistTopTracks", id)),
  ],
  [
    /^x-rincon-cpcontainer:1006006cplaylist_spotify:playlist-(\d+)/,
    (id) => asGiven(deezer("playlist", id)),
  ],
  [/^x-sonos-http:tr:(\d+).*sid=2(?!\d)/, (id) => asGiven(deezer("track", id))],
  [/^deezer:(album|artistTopTracks|playlist|track):(\d+)$/, deezer],
];

/** Works out what a URI is, for the music services that need to be told. */
export function recognize(given: string): {
  uri: string;
  description?: Description;
} {
  const uri = given.replace(/%3a/gi, ":");
  for (const [pattern, know] of RULES) {
    const match = pattern.exec(uri);
    if (!match) continue;
    const { service, ...known } = know(match[1] ?? "", match[2] ?? "");
    const account = service
      ? `SA_RINCON${service}_X_#Svc${service}-0-Token`
      : "RINCON_AssociatedZPUDN";
    return { uri: known.uri ?? uri, description: { ...known, account } };
  }
  return { uri: given };
}
