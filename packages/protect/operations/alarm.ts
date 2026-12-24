import { type Plan, ToolError } from "@agent-tools/internal";
import { needKey, type ProtectClient } from "../client";
import type { Alarm, AlarmProfile } from "../official";
import { findOne } from "./find-one";

const readAlarm = async (client: ProtectClient) => {
  const official = needKey(client, "see or change the alarm");
  return { official, alarm: await official.alarm() };
};

export const listAlarmProfiles = async (client: ProtectClient) => ({
  profiles: (await readAlarm(client)).alarm.profiles,
});

const isOn = ({ state }: AlarmProfile) => state !== "off";

const STATES = {
  off: "is off",
  arming: "is about to be armed",
  armed: "is armed",
  alarm: "has gone off, and is still on",
} as const;

const describe = ({ name, state, since }: AlarmProfile) => {
  if (!since) return `"${name}" ${STATES[state]}`;
  return `"${name}" ${STATES[state]}, ${state === "arming" ? "at" : "since"} ${since}`;
};

const describeNow = ({ profiles }: Alarm): string => {
  const on = profiles.filter(isOn);
  return on.length === 0
    ? "The alarm is off now."
    : `Now: ${on.map(describe).join(". ")}.`;
};

export async function planArming(
  client: ProtectClient,
  { profile: ref }: { profile: string },
): Promise<Plan> {
  const { official, alarm } = await readAlarm(client);
  const profile = findOne("alarm profile", alarm.profiles, ref, {
    exactly: true,
  });
  const { name, delaySeconds } = profile;
  if (isOn(profile)) {
    return {
      description: `${describeNow(alarm)} Nothing would change.`,
      apply: async () => ({ profile: name, state: profile.state }),
    };
  }
  // Protect itself only has one that's selected, and arms that.
  const other = alarm.isExternal ? undefined : alarm.profiles.find(isOn);
  if (other) {
    throw new ToolError(
      "invalid_input",
      `${describe(other)}, and only one can be armed. Disarm it first.`,
    );
  }
  const delay = delaySeconds > 0 ? `, ${delaySeconds} seconds later` : "";
  return {
    description: `${describeNow(alarm)} This would arm "${name}"${delay}.`,
    async apply() {
      await official.arm(alarm, profile);
      return { profile: name, state: delaySeconds > 0 ? "arming" : "armed" };
    },
  };
}

export async function planDisarming(
  client: ProtectClient,
  { profile: ref }: { profile?: string | undefined },
): Promise<Plan> {
  const { official, alarm } = await readAlarm(client);
  const on = alarm.profiles.filter(isOn);
  if (ref === undefined && on.length > 1) {
    const names = on.map(({ name }) => `"${name}"`).join(", ");
    throw new ToolError(
      "ambiguous",
      `More than one alarm profile is on: ${names}. Say which.`,
    );
  }
  const profile =
    ref === undefined
      ? on[0]
      : findOne("alarm profile", alarm.profiles, ref, { exactly: true });
  if (!profile || !isOn(profile)) {
    return {
      description: `${describeNow(alarm)} Nothing would change.`,
      apply: async () => ({ profile: profile?.name ?? null, state: "off" }),
    };
  }
  return {
    description: `${describeNow(alarm)} This would turn "${profile.name}" off. Nobody hears about a break-in from it after that.`,
    async apply() {
      await official.disarm(alarm, profile);
      return { profile: profile.name, state: "off" };
    },
  };
}
