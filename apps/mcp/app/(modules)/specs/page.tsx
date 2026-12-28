import {
  Button,
  EmptyState,
  InlineAlert,
  SkeletonRows,
} from "@agent-tools/design-kit";
import { Suspense } from "react";
import { requireOwner } from "../../../auth/clerk";
import { type Folder, SPECS } from "../../../db/repo-texts";
import { listReposOn } from "../../../db/repos-on";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { SourceChecked } from "../../../frame/freshness";
import { openTexts } from "../../../repo-texts/opened";
import {
  findInFiles,
  type Listed,
  list,
  listRepos,
} from "../../../repo-texts/read";
import { specsOf } from "../../../repo-texts/specs";
import { listWaiting } from "../../../repo-texts/waiting";
import type { SuggestionDetails } from "../../../suggestions/suggestions";
import { findIn, wordsIn } from "../../../texts/find";
import { count } from "../../../texts/hidden";
import { SearchShortcut } from "../guided-search";
import { livePage } from "../live-page";
import { DecisionQueue, specOf } from "./decision-queue";
import { SearchSpecs, SpecViews } from "./filters";
import { groupsOf, sourceIsOverdue } from "./index-data";
import { LookAgain, lookNow } from "./look-again";
import styles from "./page.module.css";
import { specSuggestions } from "./review-queue";
import { specFilters } from "./spec-filters";
import { DateLabel, SpecIndex } from "./spec-index";

const GITHUB_PAGE = "/connectors/github";

export const metadata = { title: "Specs" };

async function Specs({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(await searchParams))
    if (raw)
      for (const value of Array.isArray(raw) ? raw : [raw])
        params.append(key, value);
  return (
    <>
      <PageHeader title="Specs">
        <SearchShortcut noun="spec" />
      </PageHeader>
      <Page isWide>
        <Suspense fallback={<SkeletonRows rows={8} />}>
          <All userId={userId} query={params.toString()} />
        </Suspense>
      </Page>
    </>
  );
}

async function searchResults(query: string) {
  "use server";
  const userId = await requireOwner();
  if (typeof query !== "string") throw new Error("Expected a spec search.");
  return All({ userId, query, resultsOnly: true });
}

async function All({
  userId,
  query,
  resultsOnly = false,
}: {
  userId: string;
  query: string;
  resultsOnly?: boolean;
}) {
  const filters = specFilters(new URLSearchParams(query));
  const search = filters.find((chip) => chip.field === "find")?.value ?? "";
  const shelf = specsOf(userId);
  let repos = await listRepos(shelf, "owner");
  const first =
    !resultsOnly && repos.length === 0 ? await lookNow(userId) : undefined;
  if (first) repos = await listRepos(shelf, "owner");
  const all = await list(shelf, "owner");
  const [waiting, suggestions] = await Promise.all([
    listWaiting(shelf, all),
    specSuggestions(userId),
  ]);
  const areas = groupsOf(all);
  const areaOf = new Map(
    areas.flatMap((area) =>
      area.files.map((spec) => [spec.place, area.title] as const),
    ),
  );
  const now = Date.now();
  const words = wordsIn(search);
  const [accepted, repoTexts] = await Promise.all([
    openTexts(
      shelf,
      all.map((file) => ({ ...file, blob: file.approvedBlob })),
      "approved",
    ),
    openTexts(
      shelf,
      waiting.map((item) => item.spec),
      "repo",
    ),
  ]);
  const acceptedByPlace = new Map(
    [...accepted].map(([file, text]) => [file.place, text]),
  );
  const byPlace = new Map(all.map((file) => [file.place, file]));
  function matches(
    spec: Listed | undefined,
    state: string,
    title = spec?.title ?? "",
    place = spec?.place,
  ) {
    return filters.every(({ field, value, exclude }) => {
      switch (field) {
        case "find":
          return true;
        case "repo":
          return (place?.split("/")[0] === value) !== exclude;
        case "area":
          return (areaOf.get(place ?? "") === value) !== exclude;
        case "title":
          return title.toLowerCase().includes(value.toLowerCase()) !== exclude;
        case "source":
          return (
            (!!spec &&
              !spec.repo.goneSince &&
              sourceIsOverdue(spec.repo, now) === (value === "overdue")) !==
            exclude
          );
        case "status":
          return (
            (value === "waiting" ? state !== "accepted" : state === value) !==
            exclude
          );
      }
      return false;
    });
  }
  const live = [...accepted.keys()].filter(
    (file) =>
      file.approvedBlob !== null &&
      !file.repo.goneSince &&
      matches(file, "accepted"),
  );
  const retained = [...accepted.keys()].filter(
    (file) => file.repo.goneSince && matches(file, "accepted"),
  );
  const texts = new Map(accepted);
  const hits = new Map(
    findInFiles(live, texts, words).map((hit) => [hit.file, hit]),
  );
  const shown = search ? live.filter((file) => hits.has(file)) : live;
  const changes = waiting.filter(
    ({ spec }) =>
      matches(spec, spec.mark ?? "changed") &&
      (!search ||
        findInFiles([spec], repoTexts, words).length ||
        findInFiles(
          [spec],
          new Map([[spec, acceptedByPlace.get(spec.place)]]),
          words,
        ).length),
  );
  const proposed = suggestions.filter((each) => {
    const place = specOf(each);
    const spec = byPlace.get(place ?? "");
    const shown = each.isUnreadable ? undefined : each.shown;
    const details = shown?.details as SuggestionDetails | undefined;
    return (
      matches(spec, "proposal", spec?.title ?? shown?.title, place) &&
      (!search ||
        details?.suggestions.some(
          ({ after }) =>
            findIn(after, words, shown?.title ?? "").length > 0 ||
            findIn(details.before, words, shown?.title ?? "").length > 0,
        ))
    );
  });
  const overdue = live.filter(({ repo }) => sourceIsOverdue(repo, now)).length;
  const choices = Object.fromEntries(
    all.map(({ repo }) => [String(repo.repoId), repo.name]),
  );
  const synced = live
    .flatMap(({ repo }) => (repo.readAt && !repo.problem ? [repo.readAt] : []))
    .sort((a, b) => Number(b) - Number(a))[0];

  const views = (
    <SpecViews
      key={query}
      query={query}
      counts={{
        accepted: shown.length + (!search ? retained.length : 0),
        changes: changes.length + proposed.length,
      }}
      check={
        synced && (
          <span>
            Checked <DateLabel date={synced} />
            {overdue > 0 && ` · ${overdue} overdue`}
          </span>
        )
      }
      changes={
        <DecisionQueue
          waiting={changes}
          suggestions={proposed}
          all={all}
          areas={areaOf}
          accepted={acceptedByPlace}
          repoTexts={repoTexts}
          filtered={filters.length > 0}
        />
      }
      accepted={
        <>
          <SpecIndex
            title="Accepted specs"
            specs={shown}
            texts={texts}
            now={now}
            hits={hits}
            words={words}
          />
          {!search && retained.length > 0 && (
            <SpecIndex
              title="Saved copies"
              specs={retained}
              texts={texts}
              now={now}
              hits={hits}
              words={words}
            />
          )}
        </>
      }
    />
  );
  if (resultsOnly) return views;
  return (
    <div className={styles.home} data-search-layout>
      <Problems repos={repos} />
      {first?.checkedAt !== undefined && (
        <SourceChecked source="GitHub" at={first.checkedAt} />
      )}
      {!first && (
        <Suspense>
          <LookAgain userId={userId} />
        </Suspense>
      )}
      {all.length === 0 && suggestions.length === 0 ? (
        <Nothing userId={userId} repos={repos} problem={first?.problem} />
      ) : (
        <SearchSpecs
          query={query}
          repos={choices}
          areas={areas.map((area) => area.title)}
          count={shown.length}
          lookup={searchResults}
        >
          {views}
        </SearchSpecs>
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

export default livePage("specs", Specs, "GitHub");
