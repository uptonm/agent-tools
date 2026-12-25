import {
  Badge,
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
import { readConnection } from "../../../db/connections";
import { type Folder, type Shelf, SPECS } from "../../../db/repo-texts";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import {
  type Listed,
  list,
  listFirst,
  listRepos,
} from "../../../repo-texts/read";
import { specsOf } from "../../../repo-texts/specs";
import { ago } from "../../../server/time";
import { count, markUp } from "../../../texts/hidden";
import { AcceptAll } from "./accept-all";
import { pathOfSpec } from "./address";
import { Found } from "./found";
import { LookAgain, lookNow } from "./look-again";
import { MARKS } from "./marks";
import styles from "./page.module.css";
import { ChooseRepo } from "./repo";

/** GitHub's own page, where the App gets more repos. */
const INSTALLATIONS = "https://github.com/settings/installations";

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
          {!asked.words && <Waiting shelf={shelf} specs={own} />}
          <Search asked={asked} specs={specs} many={own.length} />
          {asked.words ? (
            <Found shelf={shelf} asked={asked.words} among={own} />
          ) : (
            <div className={styles.list}>
              {own.map((spec) => (
                <Row key={spec.place} spec={spec} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}

/** For each repo with something new: accepting all of what came with it, while there's any of that. */
async function Waiting({
  shelf,
  specs,
}: {
  shelf: Shelf;
  specs: readonly Listed[];
}) {
  const first = await listFirst(shelf);
  const repos = new Map(
    specs
      .filter(({ mark, repo }) => mark === "new" && repo.goneSince === null)
      .map(({ repo }) => [repo.repoId, repo.name]),
  );
  return [...repos].map(([id, name]) => (
    <div key={id} className={styles.problem}>
      <AcceptAll
        repo={name}
        {...(first.get(id) ?? { seen: [], unreadable: 0 })}
      />
    </div>
  ));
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

function Row({ spec }: { spec: Listed }) {
  const { title, repo, mark, changedAt } = spec;
  return (
    <ListRow
      href={pathOfSpec(spec)}
      title={<span dir="auto">{markUp(title)}</span>}
      subtitle={repo.name}
      trail={
        <End isGone={repo.goneSince !== null}>
          {mark ? (
            <Badge tone="warning">{MARKS[mark]}</Badge>
          ) : (
            changedAt && (
              <time
                className="ls-time"
                dateTime={changedAt.toISOString()}
                title={changedAt.toUTCString()}
              >
                {ago(changedAt)}
              </time>
            )
          )}
        </End>
      }
    />
  );
}

/** Nothing in a repo that's gone waits for the owner any more. */
const End = ({
  isGone,
  children,
}: {
  isGone: boolean;
  children: React.ReactNode;
}) => (isGone ? <Badge>Repo is gone</Badge> : children);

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
  if (!(await readConnection(userId, "github"))) {
    return (
      <EmptyState
        icon="file"
        title="No specs yet"
        actions={
          <Button size="touch" href="/connectors/github">
            Connect GitHub
          </Button>
        }
      >
        A spec is a Markdown file in the folder {SPECS.folder} of a repo.
        Connect GitHub, and the ones in your repos show up here.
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
  return (
    <EmptyState
      icon="file"
      title="No specs yet"
      actions={
        <Button size="touch" href={INSTALLATIONS} iconEnd="external">
          Choose repos on GitHub
        </Button>
      }
    >
      A spec is a Markdown file in the folder {SPECS.folder} of a repo. Put one
      there, and it shows up here by itself. GitHub is connected to{" "}
      {count(repos.length, "repo")}, and none has one.
    </EmptyState>
  );
}
