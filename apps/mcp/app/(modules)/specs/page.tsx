import {
  Button,
  EmptyState,
  InlineAlert,
  ListRow,
  SearchField,
  SkeletonRows,
} from "@agent-tools/design-kit";
import Form from "next/form";
import { Suspense } from "react";
import { requireOwner } from "../../../auth/clerk";
import { type Folder, SPECS } from "../../../db/repo-texts";
import { listReposOn } from "../../../db/repos-on";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { pathOfSpec } from "../../../repo-texts/address";
import { type Listed, list, listRepos } from "../../../repo-texts/read";
import { specsOf } from "../../../repo-texts/specs";
import { listWaiting, type Waiting } from "../../../repo-texts/waiting";
import { ago } from "../../../server/time";
import { count, markUp } from "../../../texts/hidden";
import { AcceptAll } from "./accept-all";
import { Found } from "./found";
import { LookAgain, lookNow } from "./look-again";
import { badgeOf } from "./marks";
import styles from "./page.module.css";
import { ChooseRepo } from "./repo";

/** Where the owner connects GitHub and switches repos on. */
const GITHUB_PAGE = "/connectors/github";

interface Asked {
  readonly words: string;
  /** Only in this repo. Undefined for all of them. */
  readonly repoId: number | undefined;
}

export const metadata = { title: "Specs" };

/** The specs of every repo in one list. What waits for the owner is on top, and then the latest change. */
export default async function Specs({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const { q, repo } = await searchParams;
  const asked = {
    words: typeof q === "string" ? q.trim() : "",
    repoId: Number(repo) || undefined,
  };
  return (
    <>
      <PageHeader title="Specs" />
      <Page>
        <Suspense fallback={<SkeletonRows rows={8} />}>
          <All userId={userId} asked={asked} />
        </Suspense>
      </Page>
    </>
  );
}

async function All({ userId, asked }: { userId: string; asked: Asked }) {
  const shelf = specsOf(userId);
  let repos = await listRepos(shelf, "owner");
  // The first time, there's nothing to show until it's read.
  const first = repos.length === 0 ? await lookNow(userId) : undefined;
  if (first) repos = await listRepos(shelf, "owner");
  const specs = await list(shelf, "owner");
  const own = specs.filter(
    ({ repoId }) => asked.repoId === undefined || repoId === asked.repoId,
  );
  const waiting = asked.words ? [] : await listWaiting(shelf, own);
  return (
    <>
      <Problems repos={repos} />
      {!first && (
        <Suspense>
          <div className={styles.problem}>
            <LookAgain userId={userId} />
          </div>
        </Suspense>
      )}
      {specs.length === 0 ? (
        <Nothing userId={userId} repos={repos} problem={first?.problem} />
      ) : (
        <>
          <InOnePress waiting={waiting} />
          <Search asked={asked} specs={specs} many={own.length} />
          {asked.words ? (
            <Found shelf={shelf} asked={asked.words} among={own} />
          ) : (
            <div className={styles.list}>
              {own.map((spec) => (
                <Row
                  key={spec.place}
                  spec={spec}
                  waiting={waiting.find((one) => one.spec === spec)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

/** For each repo where something waits: one press for all of it. */
function InOnePress({ waiting }: { waiting: readonly Waiting[] }) {
  const byRepo = Map.groupBy(waiting, ({ spec }) => spec.repoId);
  return [...byRepo].map(([id, inIt]) => {
    const ready = inIt.filter(({ problem }) => !problem);
    return (
      <div key={id} className={styles.problem}>
        <AcceptAll
          repo={inIt[0]?.spec.repo.name ?? ""}
          seen={ready.map(({ spec: { place, blob } }) => ({ place, blob }))}
          others={inIt.length - ready.length}
        />
      </div>
    );
  });
}

function Search({
  asked: { words, repoId },
  specs,
  many,
}: {
  asked: Asked;
  specs: readonly Listed[];
  many: number;
}) {
  const names = new Map(specs.map(({ repo }) => [repo.repoId, repo.name]));
  return (
    <search className={styles.search}>
      <Form action="/specs">
        {repoId !== undefined && (
          <input type="hidden" name="repo" value={repoId} />
        )}
        <SearchField
          key={words}
          name="q"
          placeholder={`Search ${count(many, "spec")}`}
          defaultValue={words}
          autoComplete="off"
        />
      </Form>
      {names.size > 1 && (
        <ChooseRepo
          repos={[...names]
            .map(([id, name]) => ({ id: String(id), name }))
            .toSorted((one, other) => one.name.localeCompare(other.name, "en"))}
          chosen={repoId === undefined ? "" : String(repoId)}
          words={words}
        />
      )}
    </search>
  );
}

/** Its page says what else it can be: empty lines, or the ends of lines. */
const howMuch = (places: number) =>
  places === 0 ? "no words changed" : `${count(places, "place")} changed`;

function Row({
  spec,
  waiting,
}: {
  spec: Listed;
  waiting: Waiting | undefined;
}) {
  const { title, repo, changedAt } = spec;
  const { places, problem } = waiting ?? {};
  const more = problem ?? (places !== undefined && howMuch(places));
  return (
    <ListRow
      href={pathOfSpec(spec)}
      title={<span dir="auto">{markUp(title)}</span>}
      // On a phone, only its start may fit.
      subtitle={more ? `${more} · ${repo.name}` : repo.name}
      trail={
        badgeOf(spec) ??
        (changedAt && (
          <time
            className="ls-time"
            dateTime={changedAt.toISOString()}
            title={changedAt.toUTCString()}
          >
            {ago(changedAt)}
          </time>
        ))
      }
    />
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
