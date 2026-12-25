/** The words of a name, as a repo spells them: "Agent Tools: go live" is "agent-tools-go-live". */
const spelled = (name: string) =>
  name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join("-");

/**
 * The repo that a project most likely belongs to: the one whose name is in
 * the project's, or the other way round, and of several the longest. The only
 * repo is always it. Undefined when none fits, so the owner picks one
 * themselves, and no wrong one is picked for them.
 */
export function likelyRepo(
  project: string,
  repos: readonly string[],
): string | undefined {
  if (repos.length === 1) return repos[0];
  const name = spelled(project);
  let [likely, most] = [undefined as string | undefined, 0];
  for (const repo of repos) {
    const own = spelled(repo.slice(repo.indexOf("/") + 1));
    const fits = own !== "" && (name.includes(own) || own.includes(name));
    const length = Math.min(own.length, name.length);
    if (fits && length > most) [likely, most] = [repo, length];
  }
  return likely;
}
