import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { ownerChange } from "../calls/owner-change";
import { listDevices, updateDevicePreference } from "../db/devices";
import {
  mutedNotificationReasons,
  setNotificationSound,
} from "../db/notification-sounds";
import { pushKeys } from "./keys";
import { reasonOptions } from "./log-entries";

export async function preferences(userId: string) {
  const devices = (await listDevices(userId))
    .filter((d) => !d.hasEnded)
    .map(({ id, name, isOn, soundMuted }) => ({ id, name, isOn, soundMuted }));
  return { devices, mutedReasons: await mutedNotificationReasons(userId) };
}

export const updateNotifications = ownerChange({
  name: "notifications_update",
  description:
    "Ask the owner to change delivery or sound for one existing browser from notifications_list, or sound for one reason. Enabled means audible for sound.",
  effect: "destructive",
  careful: "Changes notification delivery",
  input: z.strictObject({
    device: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    reason: z.enum(reasonOptions).optional(),
    preference: z.enum(["delivery", "sound"]),
    enabled: z.boolean(),
  }),
  action: ({ device, reason, preference, enabled }) =>
    `turn ${preference} ${enabled ? "on" : "off"} for ${device ?? reason ?? "notifications"}`,
  async plan({ device, reason, preference, enabled }, { userId }) {
    if (!!device === !!reason || (reason && preference !== "sound"))
      throw new ToolError(
        "invalid_input",
        "Choose one device or one sound reason.",
      );
    if (!pushKeys())
      throw new ToolError(
        "not_found",
        "Notifications are unavailable on this site.",
      );
    const { devices, mutedReasons } = await preferences(userId);
    const target = devices.find((d) => d.id === device);
    if (!reason && !target)
      throw new ToolError("not_found", "No active subscription with that ID.");
    const before = reason
      ? !mutedReasons.includes(reason)
      : preference === "sound"
        ? !target?.soundMuted
        : target?.isOn;
    return {
      description: `Notification ${preference} for ${reason ?? JSON.stringify(target?.name)} changes from ${before ? "on" : "off"} to ${enabled ? "on" : "off"}.`,
      async apply() {
        if (reason) await setNotificationSound(userId, reason, !enabled);
        else if (
          target &&
          before !== enabled &&
          !(await updateDevicePreference(
            userId,
            target.id,
            preference === "sound"
              ? { soundMuted: !enabled }
              : { isOn: enabled },
          ))
        )
          throw new ToolError("not_found", "This subscription has ended.");
        return { preference, enabled };
      },
    };
  },
});
