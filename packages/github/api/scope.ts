/** Account and repository targets that can be checked against the installation. */
export function scopeOf(path: string) {
  const repo = /^\/(?:agents\/)?repos\/([^/]+)\/([^/]+)(?:\/|$)/.exec(path);
  if (repo) return { account: repo[1], repository: repo[2] };
  const teamRepo =
    /^\/orgs\/([^/]+)\/teams\/[^/]+\/repos\/([^/]+)\/([^/]+)(?:\/|$)/.exec(
      path,
    );
  if (teamRepo)
    return {
      account: teamRepo[1],
      repoOwner: teamRepo[2],
      repository: teamRepo[3],
    };
  const account = /^\/(?:orgs|organizations|users)\/([^/]+)(?:\/|$)/.exec(path);
  if (account) return { account: account[1] };
  if (path === "/installation/repositories") return {};
}
