import type { ProtectClient } from "../client";

/** Tries the API key and the local user, so one that stopped working is found even when the other does everything. */
export async function checkStatus(client: ProtectClient) {
  const [recorder, cameras] = await Promise.all([
    client.recorder(),
    client.list("cameras"),
    client.localUser && client.official?.recorder(),
  ]);
  return {
    console: recorder.name ?? null,
    version: typeof recorder.version === "string" ? recorder.version : null,
    cameras: String(cameras.length),
    localUser: client.username,
  };
}
