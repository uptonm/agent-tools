import { headers } from "next/headers";
import { delegatedActivity } from "../../../db/approval-answers";
import type { Call } from "./ledger";

export async function activityTimeZone() {
  const timeZone = (await headers()).get("x-vercel-ip-timezone") ?? "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

export const answersFor = (userId: string, calls: Call[]) =>
  delegatedActivity(
    userId,
    calls.flatMap(({ id, delegatedActivityId }) =>
      delegatedActivityId ? [id, delegatedActivityId] : [id],
    ),
  );
