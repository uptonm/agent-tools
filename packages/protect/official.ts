import {
  askDevice,
  type Device,
  type DeviceRequest,
  pathPart,
  ToolError,
  withWhatStays,
} from "@agent-tools/internal";
import { z } from "zod";
import {
  itemsSchema,
  readAnswer,
  readPicture,
  recorderSchema,
  refuse,
} from "./answers";

const OFFICIAL_API = "/proxy/protect/integration/v1";

/** What this API lists. It has no locks, groups or ringtones. */
const COLLECTIONS = [
  "cameras",
  "lights",
  "sensors",
  "chimes",
  "viewers",
  "bridges",
  "liveviews",
  "users",
] as const;
type OfficialCollection = (typeof COLLECTIONS)[number];

export const isOfficialCollection = (key: string): key is OfficialCollection =>
  COLLECTIONS.some((each) => each === key);

const LOCAL_STATES = ["arming", "armed", "breach", "disabled"] as const;
const EXTERNAL_STATES = [
  "arming",
  "armed",
  "breaching",
  "breached",
  "disarmed",
] as const;

const alarmSchema = z.object({
  /** Newer consoles can leave the alarm to another app of theirs. */
  featureFlags: z
    .object({ useExternalAlarmManager: z.boolean().nullish() })
    .nullish(),
  armMode: z
    .object({
      status: z.enum(LOCAL_STATES),
      armProfileId: z.string().nullish(),
      armedAt: z.number().nullish(),
      willBeArmedAt: z.number().nullish(),
    })
    .nullish(),
});

const localProfilesSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    activationDelay: z.number().nullish(),
  }),
);

const externalProfilesSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    state: z.enum(EXTERNAL_STATES),
    state_set_at: z.string().nullish(),
    activation_delay: z.number().nullish(),
  }),
);

/** One way to arm the alarm, such as "Away" or "Night". */
export interface AlarmProfile {
  readonly id: string;
  readonly name: string;
  readonly state: "off" | "arming" | "armed" | "alarm";
  /** When that state began. For one that's arming, when it will be armed. */
  readonly since: string | null;
  /** How long it waits before it's armed. */
  readonly delaySeconds: number;
}

export interface Alarm {
  /** Whether an app outside of Protect keeps the profiles. Several can be armed then. */
  readonly isExternal: boolean;
  readonly profiles: readonly AlarmProfile[];
}

const LOCAL_STATE = {
  disabled: "off",
  arming: "arming",
  armed: "armed",
  breach: "alarm",
} as const;
const EXTERNAL_STATE = {
  disarmed: "off",
  arming: "arming",
  armed: "armed",
  breaching: "alarm",
  breached: "alarm",
} as const;

const toDate = (time: number | null | undefined) =>
  typeof time === "number" ? new Date(time).toISOString() : null;

const talkbackSchema = z.object({
  url: z.url(),
  codec: z.string(),
  samplingRate: z.number(),
});

/** What a doorbell shows. */
export interface DoorbellMessage {
  readonly type: "CUSTOM_MESSAGE" | "DO_NOT_DISTURB" | "LEAVE_PACKAGE_AT_DOOR";
  readonly text?: string;
  /** In milliseconds since 1970. The doorbell's own setting counts without one. */
  readonly resetAt?: number;
}

/** How a chime rings for one doorbell. Protect only takes all of them together. */
const ringSchema = z.looseObject({
  cameraId: z.string(),
  volume: z.number(),
});
export type Ring = z.output<typeof ringSchema>;
export const ringsSchema = z.object({ ringSettings: z.array(ringSchema) });

export type OfficialClient = ReturnType<typeof createOfficialClient>;

/** Protect's documented API, with a key from the console. Secrets are hidden before anything leaves here. */
export function createOfficialClient(device: Device, apiKey: string) {
  async function ask(request: DeviceRequest) {
    const answer = await askDevice(device, {
      ...request,
      path: `${OFFICIAL_API}/${request.path}`,
      headers: { "x-api-key": apiKey },
    });
    return answer;
  }

  async function askChecked(request: DeviceRequest) {
    const answer = await ask(request);
    refuse(answer.status, request.effect, "API key");
    return answer;
  }

  const read = async <Schema extends z.ZodType>(path: string, schema: Schema) =>
    readAnswer(await askChecked({ path, effect: "read" }), schema);

  const change = (method: "POST" | "PATCH", path: string, body?: object) =>
    askChecked({ path, method, body, effect: "write" });

  return {
    list: (key: OfficialCollection) => read(key, itemsSchema),

    async recorder() {
      const [recorder, { applicationVersion }] = await Promise.all([
        read("nvrs", recorderSchema),
        read("meta/info", z.object({ applicationVersion: z.string() })),
      ]);
      return { ...recorder, version: applicationVersion };
    },

    /** A JPEG. There are only two sizes, and not every camera has the large one. */
    async snapshot(cameraId: string, isLarge: boolean): Promise<Uint8Array> {
      const path = `cameras/${pathPart(cameraId)}/snapshot?highQuality=${isLarge}`;
      const answer = await ask({ path, effect: "read" });
      if (answer.status === 503) {
        throw new ToolError(
          "upstream",
          "UniFi Protect can't reach that camera.",
        );
      }
      refuse(answer.status, "read", "API key");
      return readPicture(answer);
    },

    async setLight(
      id: string,
      { isOn, ledLevel }: { isOn: boolean; ledLevel: number | undefined },
    ): Promise<void> {
      await change("PATCH", `lights/${pathPart(id)}`, {
        isLightForceEnabled: isOn,
        ...(ledLevel !== undefined && { lightDeviceSettings: { ledLevel } }),
      });
    },

    /** The console keeps the home position as preset -1. */
    async goToHomePosition(cameraId: string): Promise<void> {
      await change("POST", `cameras/${pathPart(cameraId)}/ptz/goto/-1`);
    },

    /** Opens the speaker, for one at a time. */
    async talkback(cameraId: string) {
      const path = `cameras/${pathPart(cameraId)}/talkback-session`;
      const answer = await ask({ path, method: "POST", effect: "write" });
      if (answer.status === 409) {
        throw new ToolError(
          "upstream",
          "Somebody is talking through that camera already. Try again later.",
        );
      }
      refuse(answer.status, "write", "API key");
      return readAnswer(answer, talkbackSchema);
    },

    async setDoorbellMessage(cameraId: string, lcdMessage: DoorbellMessage) {
      await change("PATCH", `cameras/${pathPart(cameraId)}`, { lcdMessage });
    },

    async setRings(chimeId: string, ringSettings: readonly Ring[]) {
      await change("PATCH", `chimes/${pathPart(chimeId)}`, { ringSettings });
    },

    async alarm(): Promise<Alarm> {
      const { featureFlags, armMode } = await read("nvrs", alarmSchema);
      if (featureFlags?.useExternalAlarmManager) {
        const found = await read(
          "external/arm-profiles",
          externalProfilesSchema,
        );
        return {
          isExternal: true,
          profiles: found.map((each) => ({
            id: each.id,
            name: each.title,
            state: EXTERNAL_STATE[each.state],
            since: each.state_set_at ?? null,
            delaySeconds: each.activation_delay ?? 0,
          })),
        };
      }
      const found = await read("arm-profiles", localProfilesSchema);
      const { status = "disabled", armProfileId } = armMode ?? {};
      return {
        isExternal: false,
        profiles: found.map(({ id, name, activationDelay }) => {
          const state = id === armProfileId ? LOCAL_STATE[status] : "off";
          const since =
            state === "arming" ? armMode?.willBeArmedAt : armMode?.armedAt;
          return {
            id,
            name,
            state,
            since: state === "off" ? null : toDate(since),
            delaySeconds: (activationDelay ?? 0) / 1000,
          };
        }),
      };
    },

    async arm({ isExternal }: Alarm, { id }: AlarmProfile): Promise<void> {
      if (isExternal) {
        await change(
          "POST",
          `external/arm-profiles/${pathPart(id)}/actions/arm`,
        );
        return;
      }
      await change("PATCH", "arm-profiles/settings", { armProfileId: id });
      await withWhatStays(
        "The alarm uses this profile from now on, whether it's armed or not.",
        () => change("POST", "arm-profiles/enable"),
      );
    },

    async disarm({ isExternal }: Alarm, { id }: AlarmProfile): Promise<void> {
      await change(
        "POST",
        isExternal
          ? `external/arm-profiles/${pathPart(id)}/actions/disarm`
          : "arm-profiles/disable",
      );
    },
  };
}
