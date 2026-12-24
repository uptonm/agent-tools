import { type Plan, ToolError } from "@agent-tools/internal";
import type { AssistantClient } from "../client";
import { findState } from "./find-entity";
import { callService } from "./services";
import { canDo, nameOf } from "./states";

/** What opens the home: covers such as blinds and garage doors, and locks. */

export const COVER_ACTIONS = ["open", "close", "stop", "position"] as const;
type CoverAction = (typeof COVER_ACTIONS)[number];

const COVER = {
  open: { feature: 1, service: "cover.open_cover", result: "It opens." },
  close: { feature: 2, service: "cover.close_cover", result: "It closes." },
  stop: { feature: 8, service: "cover.stop_cover", result: "It stops there." },
  position: { feature: 4, service: "cover.set_cover_position" },
} as const;

interface CoverMove {
  cover: string;
  action: CoverAction;
  position?: number | undefined;
}

export async function planCoverMove(
  client: AssistantClient,
  { cover: ref, action, position }: CoverMove,
): Promise<Plan> {
  const cover = await findState(client, {
    domain: "cover",
    ref,
    match: "exact",
  });
  const { entity_id, state, attributes } = cover;
  const { feature, service } = COVER[action];
  if (!canDo(cover, feature)) {
    throw new ToolError(
      "invalid_input",
      `${nameOf(cover)} can't do this: ${action}.`,
    );
  }
  const now = attributes.current_position;
  const where = typeof now === "number" ? `, at ${now}%` : "";
  const result =
    action === "position"
      ? `It goes to ${position}%, where 100% is open.`
      : COVER[action].result;
  const kind = attributes.device_class;
  return {
    description: [
      `${nameOf(cover)}${typeof kind === "string" ? `, a ${kind},` : ""} is ${state} now${where}.`,
      result,
    ].join(" "),
    async apply() {
      const changed = await callService(client, service, {
        entity_id,
        ...(action === "position" && { position }),
      });
      return { entity_id, action, changed };
    },
  };
}

export const LOCK_ACTIONS = ["lock", "unlock", "open"] as const;
type LockAction = (typeof LOCK_ACTIONS)[number];

const CAN_OPEN = 1;
const LOCK_RESULT = {
  lock: "It locks.",
  unlock: "It unlocks, and then anyone can open it.",
  open: "It unlocks and opens the door.",
} as const;

interface LockChange {
  lock: string;
  action: LockAction;
  code?: string | undefined;
}

export async function planLockChange(
  client: AssistantClient,
  { lock: ref, action, code }: LockChange,
): Promise<Plan> {
  const lock = await findState(client, { domain: "lock", ref, match: "exact" });
  const { entity_id, state } = lock;
  if (action === "open" && !canDo(lock, CAN_OPEN)) {
    throw new ToolError(
      "invalid_input",
      `${nameOf(lock)} can only lock and unlock.`,
    );
  }
  return {
    description: `${nameOf(lock)} is ${state} now. ${LOCK_RESULT[action]}`,
    async apply() {
      const changed = await callService(client, `lock.${action}`, {
        entity_id,
        ...(code !== undefined && { code }),
      });
      return { entity_id, action, changed };
    },
  };
}
