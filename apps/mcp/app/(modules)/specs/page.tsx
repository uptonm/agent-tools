import {
  Button,
  EmptyState,
  Icon,
  InlineAlert,
  SkeletonRows,
} from "@agent-tools/design-kit";
import { Suspense } from "react";
import { requireOwner } from "../../../auth/clerk";
import { type Folder, SPECS } from "../../../db/repo-texts";
import { listReposOn } from "../../../db/repos-on";
import { listWaiting as listDecisions } from "../../../decisions/look";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { openTexts } from "../../../repo-texts/opened";
import { findInFiles, list, listRepos } from "../../../repo-texts/read";
import { specsOf } from "../../../repo-texts/specs";
import { listWaiting } from "../../../repo-texts/waiting";
import { wordsIn } from "../../../texts/find";
import { count } from "../../../texts/hidden";
import { DecisionQueue, specOf } from "./decision-queue";
import { type Filters, IndexFilters, SearchSpecs } from "./filters";
import { sourceIsOverdue } from "./index-data";
import { LookAgain, lookNow } from "./look-again";
import styles from "./page.module.css";
import { DateLabel, SpecIndex } from "./spec-index";

const GITHUB_PAGE = "/connectors/github";

export const metadata = { title: "Specs" };

export default async function Specs({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const { q, repo, freshness } = await searchParams;
  const filters: Filters = {
    words: typeof q === "string" ? q.trim() : "",
    repoId: typeof repo === "string" ? Number(repo) || undefined : undefined,
    freshness:
      freshness === "checked" || freshness === "overdue"
        ? freshness
        : undefined,
  };
  return (
    <>
      <PageHeader title="Specs" />
      <Page isWide>
        <Suspense fallback={<SkeletonRows rows={8} />}>
          <All userId={userId} filters={filters} />
        </Suspense>
      </Page>
    </>
  );
}

async function All({ userId, filters }: { userId: string; filters: Filters }) {
  const shelf = specsOf(userId);
  let repos = await listRepos(shelf, "owner");
  const first = repos.length === 0 ? await lookNow(userId) : undefined;
  if (first) repos = await listRepos(shelf, "owner");
  const all = await list(shelf, "owner");
  const [waiting, decisions] = await Promise.all([
    listWaiting(shelf, all),
    listDecisions(userId, { kind: SPECS.kind }),
  ]);
  const suggestions = decisions.filter(({ status }) => status === "waiting");
  const proposals = new Set(suggestions.flatMap((each) => specOf(each) ?? []));
  const scoped = all.filter(
    ({ repoId }) => filters.repoId === undefined || filters.repoId === repoId,
  );
  const live = scoped.filter(
    ({ repo, blob }) => repo.goneSince === null && blob !== null,
  );
  const retained = scoped.filter(({ repo }) => repo.goneSince !== null);
  const now = Date.now();
  const overdue = live.filter(({ repo }) => sourceIsOverdue(repo, now)).length;
  const eligible = live.filter(
    ({ repo }) =>
      !filters.freshness ||
      sourceIsOverdue(repo, now) === (filters.freshness === "overdue"),
  );
  const words = wordsIn(filters.words);
  const texts = await openTexts(shelf, eligible, "repo");
  const hits = new Map(
    findInFiles(eligible, texts, words).map((hit) => [hit.file, hit]),
  );
  const shown = filters.words
    ? eligible.filter((file) => hits.has(file))
    : eligible;
  const choices = [
    ...new Map(all.map(({ repo }) => [repo.repoId, repo])).values(),
  ]
    .map(({ repoId, name }) => ({ id: String(repoId), name }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
  const chosen = choices.find(({ id }) => id === String(filters.repoId));
  const synced = live
    .flatMap(({ repo }) => (repo.readAt && !repo.problem ? [repo.readAt] : []))
    .sort((a, b) => Number(b) - Number(a))[0];
  const onMain = live.every(({ repo }) => repo.branch === "main");
  return (
    <div className={styles.home}>
      <header className={styles.intro}>
        <div>
          {(chosen || choices.length === 1) && (
            <p className={styles.repoName}>
              <Icon name="branch" size={14} />{" "}
              {chosen?.name ?? choices[0]?.name}
            </p>
          )}
          <h1 className="ls-h1">
            {onMain ? "Specs on main" : "Specs on GitHub"}
          </h1>
          <p>Specs live beside the code in GitHub.</p>
        </div>
        {all.length > 0 && <SearchSpecs filters={filters} />}
      </header>
      <Problems repos={repos} />
      {!first && (
        <Suspense>
          <LookAgain userId={userId} />
        </Suspense>
      )}
      {all.length > 0 && (
        <div className={styles.freshness}>
          <div className={styles.explained}>
            <Icon name="branch" size={14} />
            <p>
              Checked against{" "}
              {onMain ? (
                <>
                  GitHub <code>main</code>
                </>
              ) : (
                "the default branch on GitHub"
              )}{" "}
              in the last 24h.
              <span className={styles.overdueNote}>
                {" "}
                Overdue if the check is older or couldn't finish.
              </span>
              {synced && (
                <span className={styles.lastSync}>
                  {" "}
                  · Latest check <DateLabel date={synced} />
                </span>
              )}
            </p>
          </div>
          <IndexFilters
            filters={filters}
            repos={choices}
            tabs={[
              { id: "all", label: "All", count: live.length },
              { id: "checked", label: "Checked", count: live.length - overdue },
              { id: "overdue", label: "Overdue", count: overdue },
            ]}
          />
        </div>
      )}
      <DecisionQueue waiting={waiting} suggestions={suggestions} all={all} />
      {all.length === 0 ? (
        <Nothing userId={userId} repos={repos} problem={first?.problem} />
      ) : (
        <>
          <SpecIndex
            title={onMain ? "Main branch" : "Default branches"}
            specs={shown}
            texts={texts}
            proposals={proposals}
            now={now}
            hits={hits}
            words={words}
          />
          {!filters.words && !filters.freshness && retained.length > 0 && (
            <SpecIndex
              title="Saved copies"
              specs={retained}
              texts={texts}
              proposals={proposals}
              now={now}
              hits={hits}
              words={words}
            />
          )}
        </>
      )}
    </div>
  );
}

/** Which repos may have something newer than the copy. */
function Problems({ repos }: { repos: readonly Folder[] }) {
  const there = repos.filter(({ goneSince }) => goneSince === null);
  const failed = there.filter(({ problem }) => problem !== null);
  const unread = there.filter(
    ({ problem, readAt, skippedAt }) =>
      problem === null && (readAt === null || skippedAt !== null),
  );
  return (
    <>
      {failed.length > 0 && (
        <div className={styles.problem}>
          <InlineAlert tone="warning" title="Some repos couldn't be read">
            {failed.map(({ repoId, name, problem }) => (
              <p key={repoId} className={styles.one}>
                {name}: {problem}
              </p>
            ))}
          </InlineAlert>
        </div>
      )}
      {unread.length > 0 && (
        <div className={styles.problem}>
          <InlineAlert tone="info">
            There was no time to read {count(unread.length, "repo")} yet. Open
            this page again in a minute.
          </InlineAlert>
        </div>
      )}
    </>
  );
}

/** Why there's no spec, and what to do about it. */
async function Nothing({
  userId,
  repos,
  problem,
}: {
  userId: string;
  repos: readonly Folder[];
  problem: string | undefined;
}) {
  const on = await listReposOn(userId);
  if (!on) {
    return (
      <EmptyState
        icon="file"
        title="No specs yet"
        actions={
          <Button size="touch" href={GITHUB_PAGE}>
            Connect GitHub
          </Button>
        }
      >
        A spec is a Markdown file in the folder {SPECS.folder} of a repo.
        Connect GitHub, and the ones in your repos show up here.
      </EmptyState>
    );
  }
  if (on.length === 0) {
    return (
      <EmptyState
        icon="file"
        title="No repo is on"
        actions={
          <Button size="touch" href={GITHUB_PAGE}>
            Turn repos on
          </Button>
        }
      >
        A spec is a Markdown file in the folder {SPECS.folder} of a repo. Turn a
        repo on, and the ones in it show up here.
      </EmptyState>
    );
  }
  if (problem || repos.length === 0) {
    return (
      <EmptyState icon="file" title="Your specs couldn't be read">
        {problem} Open this page again in a minute.
      </EmptyState>
    );
  }
  const there = repos.filter(({ goneSince }) => goneSince === null);
  return (
    <EmptyState
      icon="file"
      title="No specs yet"
      actions={
        <Button size="touch" href={GITHUB_PAGE}>
          Turn repos on
        </Button>
      }
    >
      A spec is a Markdown file in the folder {SPECS.folder} of a repo. Put one
      there, and it shows up here by itself.{" "}
      {there.length === 0 && "The GitHub App can't see any repo that's on."}
      {there.length === 1 && "1 repo is on, and it has none."}
      {there.length > 1 && `${there.length} repos are on, and none has one.`}
    </EmptyState>
  );
}
