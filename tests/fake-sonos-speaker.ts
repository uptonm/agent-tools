import { get } from "node:http";
import { didl, type Item, track } from "./fake-sonos-data";

/** A refusal with one of UPnP's or Sonos' error codes. */
export class Refusal extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`UPnP ${code}`);
    this.code = code;
  }
}

type Args = Record<string, string>;
type Answer = Record<string, string | number>;

/** Only a group's coordinator does these. */
const COORDINATOR_ONLY =
  /^(Play|Pause|Next|Previous|Seek|AddURIToQueue|RemoveAllTracksFromQueue|SetPlayMode|SetCrossfadeMode|ConfigureSleepTimer)$/;

const PLAYS_FOR_MS = 400;

export class FakeSpeaker {
  leader: FakeSpeaker = this;
  hidden = false;
  queue: Item[] = [];
  uri = "";
  metadata = "";
  state = "STOPPED";
  track = 0;
  position = "0:00:00";
  playMode = "NORMAL";
  crossfade = "0";
  sleepTimer = "";
  volumes: Args = { Master: "20", LF: "100", RF: "100" };
  muted = "0";
  tone: Args = { Bass: "0", Treble: "2", Loudness: "1" };
  groupVolume = "15";
  groupMuted = "0";
  /** Only home theater speakers have any. */
  eq: Args = {};
  /** What it fetched to play, and how loud it was then. */
  heard: { type?: string; bytes: Buffer; volume?: string }[] = [];
  /** What a radio station sends about the song. */
  streamMetadata = "";

  constructor(
    readonly uuid: string,
    readonly name: string,
    readonly host: string,
  ) {}

  follow(leader: FakeSpeaker) {
    this.leader = leader;
    this.uri = leader === this ? "" : `x-rincon:${leader.uuid}`;
    this.state = leader === this ? "STOPPED" : "PLAYING";
  }

  private play() {
    if (!this.uri) throw new Refusal(701);
    if (this.uri.startsWith("x-rincon-queue:") && this.queue.length === 0) {
      throw new Refusal(701);
    }
    this.state = "TRANSITIONING";
    const { uri } = this;
    const startThenEnd = (end: string) => {
      this.state = "PLAYING";
      setTimeout(() => {
        if (this.uri === uri && this.state === "PLAYING") this.state = end;
      }, PLAYS_FOR_MS);
    };
    if (uri.startsWith("http://")) {
      // Comes from the speaker's own address, as it would from a real one.
      get(uri, { localAddress: this.host }, (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk) => chunks.push(chunk));
        response.on("end", () => {
          this.heard.push({
            type: response.headers["content-type"],
            bytes: Buffer.concat(chunks),
            volume: this.volumes.Master,
          });
          if (response.statusCode === 200) startThenEnd("STOPPED");
          else this.state = "STOPPED";
        });
      }).on("error", () => {
        this.state = "STOPPED";
      });
    } else if (uri.includes("chime.mp3")) startThenEnd("TRANSITIONING");
    else if (uri.includes("silent.mp3")) this.state = "STOPPED";
    else this.state = "PLAYING";
  }

  private setUri(args: Args, all: readonly FakeSpeaker[]) {
    const uri = args.CurrentURI ?? "";
    // Real ones refuse a Spotify track that isn't in the queue.
    if (/^(x-sonos-spotify|x-rincon-cpcontainer|file):/.test(uri)) {
      throw new Refusal(714);
    }
    if (/^x-(?!rincon|sonos-hta)[\w-]+:.*:/.test(uri)) throw new Refusal(714);
    const leader = all.find((each) => uri === `x-rincon:${each.uuid}`);
    if (leader && leader.leader !== leader) throw new Refusal(714);
    this.follow(leader ?? this);
    this.uri = uri;
    this.metadata = args.CurrentURIMetaData ?? "";
    this.track = uri.startsWith("x-rincon-queue:") ? 1 : 0;
    this.position = "0:00:00";
    if (!leader) this.state = "STOPPED";
  }

  private seek({ Unit, Target = "" }: Args) {
    if (Unit === "TRACK_NR") {
      const place = Number(Target);
      if (!this.uri.startsWith("x-rincon-queue:")) throw new Refusal(701);
      if (place < 1 || place > this.queue.length) throw new Refusal(711);
      this.track = place;
      this.position = "0:00:00";
      return;
    }
    if (!/^\d+:\d\d:\d\d$/.test(Target)) throw new Refusal(402);
    if (!this.uri.startsWith("x-rincon-queue:")) throw new Refusal(710);
    if (Target > "0:03:00") throw new Refusal(711);
    this.position = Target;
  }

  private addToQueue(args: Args): Answer {
    const uri = args.EnqueuedURI ?? "";
    if (/^[\w-]+:.*:/.test(uri) && !uri.startsWith("http")) {
      throw new Refusal(714);
    }
    const isAlbum = /^(x-rincon-cpcontainer|file):/.test(uri);
    if (isAlbum && !args.EnqueuedURIMetaData) throw new Refusal(402);
    const added = (isAlbum ? ["One", "Two"] : ["Added"]).map((title) => ({
      ...track("Q:0/new", title),
      uri,
    }));
    const wanted = Number(args.DesiredFirstTrackNumberEnqueued);
    const place = wanted || this.queue.length + 1;
    this.queue.splice(place - 1, 0, ...added);
    return {
      FirstTrackNumberEnqueued: place,
      NumTracksAdded: added.length,
      NewQueueLength: this.queue.length,
    };
  }

  private media(): Answer {
    const track = this.uri.startsWith("x-rincon-queue:")
      ? this.queue[this.track - 1]
      : undefined;
    return {
      Track: track ? this.track : 0,
      TrackDuration: track?.duration ?? "NOT_IMPLEMENTED",
      TrackMetaData: track ? didl([track]) : this.streamMetadata,
      TrackURI: track?.uri ?? this.uri,
      RelTime: track ? this.position : "NOT_IMPLEMENTED",
      AbsTime: "NOT_IMPLEMENTED",
      RelCount: 2147483647,
      AbsCount: 2147483647,
    };
  }

  answer(action: string, args: Args, all: readonly FakeSpeaker[]): Answer {
    if (COORDINATOR_ONLY.test(action) && this.leader !== this) {
      throw new Refusal(800);
    }
    const tone = action.match(/^([GS])et(Bass|Treble|Loudness)$/);
    if (tone) {
      const [, kind, name = ""] = tone;
      if (kind === "G") return { [`Current${name}`]: this.tone[name] ?? "" };
      this.tone[name] = args[`Desired${name}`] ?? "";
      return {};
    }
    switch (action) {
      case "Play":
        this.play();
        return {};
      case "Pause":
        if (this.state !== "PLAYING") throw new Refusal(701);
        this.state = "PAUSED_PLAYBACK";
        return {};
      case "Stop":
        if (this.leader !== this) throw new Refusal(800);
        this.state = "STOPPED";
        return {};
      case "Next":
      case "Previous": {
        const place = this.track + (action === "Next" ? 1 : -1);
        if (!this.queue[place - 1]) throw new Refusal(711);
        this.track = place;
        return {};
      }
      case "Seek":
        this.seek(args);
        return {};
      case "SetAVTransportURI":
        this.setUri(args, all);
        return {};
      case "BecomeCoordinatorOfStandaloneGroup":
        this.follow(this);
        return {};
      case "GetPositionInfo":
        return this.media();
      case "GetTransportInfo":
        return {
          CurrentTransportState: this.state,
          CurrentTransportStatus: "OK",
          CurrentSpeed: 1,
        };
      case "GetCurrentTransportActions":
        return { Actions: "Play,Pause,Stop" };
      case "GetMediaInfo":
        return {
          NrTracks: this.queue.length,
          CurrentURI: this.uri,
          CurrentURIMetaData: this.metadata,
        };
      case "GetTransportSettings":
        return { PlayMode: this.playMode, RecQualityMode: "NOT_IMPLEMENTED" };
      case "SetPlayMode":
        this.playMode = args.NewPlayMode ?? "";
        return {};
      case "GetCrossfadeMode":
        return { CrossfadeMode: this.crossfade };
      case "SetCrossfadeMode":
        this.crossfade = args.CrossfadeMode ?? "";
        return {};
      case "GetRemainingSleepTimerDuration":
        return {
          RemainingSleepTimerDuration: this.sleepTimer,
          CurrentSleepTimerGeneration: 1,
        };
      case "ConfigureSleepTimer":
        this.sleepTimer = args.NewSleepTimerDuration ?? "";
        return {};
      case "AddURIToQueue":
        return this.addToQueue(args);
      case "RemoveAllTracksFromQueue":
        this.queue = [];
        return {};
      case "RemoveTrackRangeFromQueue":
        this.queue.splice(
          Number(args.StartingIndex) - 1,
          Number(args.NumberOfTracks),
        );
        return { NewUpdateID: 2 };
      case "GetVolume":
        return { CurrentVolume: this.volumes[args.Channel ?? ""] ?? "" };
      case "SetVolume":
        this.volumes[args.Channel ?? ""] = args.DesiredVolume ?? "";
        return {};
      case "GetMute":
        return { CurrentMute: this.muted };
      case "SetMute":
        this.muted = args.DesiredMute ?? "";
        return {};
      case "GetEQ": {
        const value = this.eq[args.EQType ?? ""];
        if (value === undefined) throw new Refusal(402);
        return { CurrentValue: value };
      }
      case "SetEQ":
        if (!((args.EQType ?? "") in this.eq)) throw new Refusal(402);
        this.eq[args.EQType ?? ""] = args.DesiredValue ?? "";
        return {};
      case "GetGroupVolume":
        return { CurrentVolume: this.groupVolume };
      case "SnapshotGroupVolume":
        return {};
      case "SetGroupVolume":
        this.groupVolume = args.DesiredVolume ?? "";
        return {};
      case "GetGroupMute":
        return { CurrentMute: this.groupMuted };
      case "SetGroupMute":
        this.groupMuted = args.DesiredMute ?? "";
        return {};
      case "GetZoneInfo":
        return {
          SerialNumber: `serial-${this.uuid}`,
          SoftwareVersion: "95.0-77060",
          HardwareVersion: "1.2",
          IPAddress: this.host,
          MACAddress: "00:00:5E:00:53:01",
        };
      case "GetLEDState":
        return { CurrentLEDState: "On" };
      case "GetZoneAttributes":
        return {
          CurrentZoneName: this.name,
          CurrentIcon: "x-rincon-roomicon:kitchen",
          CurrentConfiguration: 1,
        };
      default:
        throw new Refusal(401);
    }
  }
}
