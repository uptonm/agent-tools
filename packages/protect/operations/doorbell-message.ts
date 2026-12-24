import type { Plan } from "@agent-tools/internal";
import { z } from "zod";
import { needKey, type ProtectClient } from "../client";
import type { DoorbellMessage } from "../official";
import { cameras, getToChange } from "./collections";

export const READY_MESSAGES = ["leave-package", "do-not-disturb"] as const;
type ReadyMessage = (typeof READY_MESSAGES)[number];

const TYPES = {
  "leave-package": "LEAVE_PACKAGE_AT_DOOR",
  "do-not-disturb": "DO_NOT_DISTURB",
} as const;

const TEXTS: Record<string, string> = {
  LEAVE_PACKAGE_AT_DOOR: "Leave package at door",
  DO_NOT_DISTURB: "Do not disturb",
};

/** Empty on a doorbell that shows its usual text, and on a camera without a screen. */
const shownSchema = z.object({
  lcdMessage: z.object({
    type: z.string().optional(),
    text: z.string().optional(),
  }),
});

const textOf = ({
  type = "",
  text,
}: {
  type?: string | undefined;
  text?: string | undefined;
}) => TEXTS[type] ?? text;

interface NewMessage {
  camera: string;
  text?: string | undefined;
  ready?: ReadyMessage | undefined;
  minutes?: number | undefined;
}

export async function planDoorbellMessage(
  client: ProtectClient,
  { camera: ref, text, ready, minutes }: NewMessage,
): Promise<Plan> {
  const official = needKey(client, "write on a doorbell's screen");
  const camera = await getToChange(client, cameras, ref);
  const shown = shownSchema.safeParse(camera).data?.lcdMessage ?? {};
  const now = textOf(shown);
  const message: DoorbellMessage = {
    ...(ready
      ? { type: TYPES[ready] }
      : { type: "CUSTOM_MESSAGE", text: text ?? "" }),
    ...(minutes !== undefined && { resetAt: Date.now() + minutes * 60_000 }),
  };
  const then = textOf(message);
  const howLong =
    minutes === undefined
      ? "for as long as its own setting says"
      : `for ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return {
    description: [
      now
        ? `The screen of ${camera.name} shows "${now}" now.`
        : `The screen of ${camera.name} shows its usual text now.`,
      `It would show "${then}" ${howLong}, for everyone at the door.`,
    ].join(" "),
    async apply() {
      await official.setDoorbellMessage(camera.id, message);
      return { camera: camera.name, shows: then, minutes: minutes ?? null };
    },
  };
}
