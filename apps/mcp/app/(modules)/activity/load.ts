import { headers } from "next/headers";

export async function activityTimeZone() {
  const timeZone = (await headers()).get("x-vercel-ip-timezone") ?? "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}
