import { getNewestRelease } from "./hosted-app";
import { readLogin } from "./saved-login";

declare const RELEASE: number | undefined;

/** Which release this is. Filled in by build-release.sh, and undefined in any other build. */
export const release = typeof RELEASE === "number" ? RELEASE : undefined;

/**
 * An older CLI runs this from the file it just downloaded, signed out, and
 * only installs it if the first line is the release's name. So never change
 * that line.
 */
export async function version(): Promise<void> {
  console.log(release ? `v${release}` : "Built by hand, not a release.");
  // An agent without a sign-in of its own hears how it gets one.
  const login = await readLogin();
  if (!login) {
    console.log("Sign in to see if there's a newer one: agent-tools login");
    return;
  }
  const newest = await getNewestRelease(login);
  if (!release) console.log(`The newest release is v${newest}.`);
  else if (newest > release) {
    console.log(`v${newest} is out. Run: agent-tools upgrade`);
  } else console.log("This is the newest release.");
}
