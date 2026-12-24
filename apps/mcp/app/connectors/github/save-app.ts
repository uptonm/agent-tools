import type { claimCreatedApp } from "@agent-tools/github";
import { saveField } from "../../../db/key-store";

type Credential = Awaited<ReturnType<typeof claimCreatedApp>>["credential"];

export async function saveApp(userId: string, credential: Credential) {
  await saveField(userId, "github", "appId", credential.appId);
  await saveField(userId, "github", "privateKey", credential.privateKey);
}
