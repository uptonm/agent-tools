import { describeApp, installUrl } from "@agent-tools/github";
import { attempt } from "../../../attempt";
import { createState } from "../../../auth/callback-state";
import { neonKeyStore } from "../../../db/key-store";
import { RepoList } from "./repo-list";

interface Props {
  userId: string;
  /** Which page of repos to show. */
  page: number;
}

/** Where the App is installed and what it can read, straight from GitHub. */
export async function Installation({ userId, page }: Props) {
  let app: Awaited<ReturnType<typeof describeApp>> | undefined;
  const result = await attempt(async () => {
    app = await describeApp({ userId, keys: neonKeyStore }, page);
  });
  if (!result.ok) return <p>Not working. {result.error.message}</p>;
  if (!app) return null;

  const { slug, installation } = app;
  const settings = (
    <a href={`https://github.com/settings/apps/${slug}`}>App settings ↗</a>
  );
  if (!installation) {
    const state = createState(userId, "github-install");
    return (
      <>
        <p>
          {slug} isn't installed. Pick the repos it can read. If GitHub doesn't
          send you back here, reload this page.
        </p>
        <p>
          <a href={installUrl(slug, state)}>Install on GitHub ↗</a> {settings}
        </p>
      </>
    );
  }
  const manage = <a href={installation.url}>Change repos or uninstall ↗</a>;
  if (installation.isSuspended) {
    return (
      <p>
        {slug} is suspended. {manage}
      </p>
    );
  }
  const { repos, repoCount, pageCount, missingPermissions } = installation;
  return (
    <>
      <p>
        {missingPermissions.length > 0
          ? `Missing permissions: ${missingPermissions.join(", ")}.`
          : "Working."}{" "}
        {slug} can read {repoCount} {repoCount === 1 ? "repo" : "repos"}.
      </p>
      <RepoList repos={repos} page={page} pageCount={pageCount} />
      <p>
        {manage} {settings}
      </p>
    </>
  );
}
