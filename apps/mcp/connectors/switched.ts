import { lookSoon } from "../queue/look";
import { endRequestsIn } from "../queue/runs";
import { repoSwitched } from "../repo-texts/specs";
import { repoSwitched as rulesRepoSwitched } from "../rules/rules";
import { note } from "../server/note";

/** Keep specs and the queue in sync whether the owner pressed the switch or approved a request. */
export async function afterRepoSwitch(
  userId: string,
  id: number,
  isOn: boolean,
  previousName?: string,
) {
  await repoSwitched(userId, id, isOn);
  await note("the rules after a repo was switched on or off", () =>
    rulesRepoSwitched(userId, id, isOn),
  );
  if (isOn) lookSoon(userId);
  else if (previousName) {
    const what = "that the requests to start a plan in a repo are over";
    await note(what, () => endRequestsIn(userId, previousName));
  }
}
