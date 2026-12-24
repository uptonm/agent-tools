import { createManifest } from "@agent-tools/github";
import { headers } from "next/headers";
import { createState } from "../../../auth/callback-state";

/** Where this app lives, as the browser sees it. */
async function origin(): Promise<string> {
  const sent = await headers();
  const host = sent.get("x-forwarded-host") ?? sent.get("host");
  return `${sent.get("x-forwarded-proto") ?? "https"}://${host}`;
}

/** Sends GitHub everything it needs to make the App. GitHub shows it and asks first. */
export async function CreateAppForm({ userId }: { userId: string }) {
  const home = await origin();
  const manifest = createManifest({
    home,
    created: `${home}/connectors/github/created`,
    installed: `${home}/connectors/github/installed`,
  });
  const state = createState(userId, "github-create");
  return (
    <form
      action={`https://github.com/settings/apps/new?state=${state}`}
      method="post"
    >
      <input type="hidden" name="manifest" value={JSON.stringify(manifest)} />
      <button type="submit">Create the App on GitHub ↗</button>
    </form>
  );
}
