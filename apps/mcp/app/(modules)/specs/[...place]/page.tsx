import { EmptyState, InlineAlert, TextLink } from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import { cache, type ReactNode, Suspense } from "react";
import { requireOwner } from "../../../../auth/clerk";
import { DAYS_GONE } from "../../../../db/repo-texts";
import { PageTitle, PageWithRail } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { pathOfSpec, placeFrom } from "../../../../repo-texts/address";
import {
  type Listed,
  list,
  type Opened,
  open,
} from "../../../../repo-texts/read";
import { specsOf } from "../../../../repo-texts/specs";
import {
  canBeAccepted,
  differenceIn,
  placesIn,
} from "../../../../repo-texts/waiting";
import { agoAfter, dayOf } from "../../../../server/time";
import { Changes } from "../../../../texts/changes";
import type { Difference } from "../../../../texts/compare";
import { count, markUp } from "../../../../texts/hidden";
import { Markdown } from "../../../../texts/markdown";
import { MOST_CHARACTERS } from "../../../../texts/paragraphs";
import { sectionsOf } from "../../../../texts/sections";
import { githubPageOf, linksIn } from "../address";
import { CommitAuthor } from "../author";
import { LookAgain, lookNow } from "../look-again";
import { Contents, type Heading, Where } from "./contents";
import { Decide } from "./decide";
import styles from "./page.module.css";
import { SpecReader } from "./reader";

const DAY_MS = 24 * 60 * 60_000;
/** With fewer, the whole page is as short as its contents would be. */
const FEWEST_HEADINGS = 3;

interface Props {
  params: Promise<{ place: string[] }>;
  searchParams?: Promise<{ review?: string }>;
}

/** Once for the page and its title. */
const find = cache(
  async (userId: string, place: string | undefined) =>
    place && open(specsOf(userId), "owner", place),
);

/** What the owner has approved as its name. Anybody can have written another one since, or picked the file's. */
const nameOf = (spec: Opened) => spec.approvedHeading ?? "Spec";

export async function generateMetadata({ params }: Props) {
  const userId = await requireOwner();
  const spec = await find(userId, placeFrom((await params).place));
  return { title: spec ? nameOf(spec) : "Spec" };
}

/** One spec, to read. When it isn't what the owner last approved, also what's different, and what they can do about that. */
export default async function SpecPage({ params, searchParams }: Props) {
  const userId = await requireOwner();
  const place = placeFrom((await params).place);
  let spec = await find(userId, place);
  const isNew = !spec && place !== undefined;
  if (isNew) {
    // Somebody may have pushed it a moment ago.
    await lookNow(userId);
    spec = await open(specsOf(userId), "owner", place);
  }
  if (!spec) notFound();
  const all = await list(specsOf(userId), "owner");
  const name = nameOf(spec);
  const review = (await searchParams)?.review === "1";
  if (!review && spec.text !== undefined && !spec.repo.goneSince) {
    return (
      <SpecReader
        spec={spec}
        userId={userId}
        all={all}
        name={spec.approvedHeading ?? spec.title}
      >
        {!isNew && (
          <Suspense>
            <LookAgain userId={userId} />
          </Suspense>
        )}
      </SpecReader>
    );
  }
  const linkTo = linksIn(spec, all);
  const { text, approved, mark } = spec;
  const difference = differenceIn(spec);
  const shown = text ?? (mark === "deleted" ? approved : undefined);
  const headings = shown === undefined ? [] : headingsIn(shown);
  const hasContents = headings.length >= FEWEST_HEADINGS;
  return (
    <>
      <PageHeader
        title={name}
        parents={[{ label: "Specs", href: "/specs", icon: "file" }]}
      >
        {review && spec.text !== undefined && !spec.repo.goneSince && (
          <TextLink href={pathOfSpec(spec)}>Read spec</TextLink>
        )}
      </PageHeader>
      {hasContents && <Where headings={headings} />}
      <PageWithRail
        top={
          <>
            {!isNew && (
              <Suspense>
                <div className={styles.problem}>
                  <LookAgain userId={userId} />
                </div>
              </Suspense>
            )}
            <Why spec={spec} difference={difference} twin={twinOf(spec, all)} />
            {!hasTitle(shown) && <PageTitle title={name} />}
            <About spec={spec} />
            {shown === undefined ? (
              <CantBeShown spec={spec} />
            ) : difference ? (
              <Changes difference={difference} linkTo={linkTo} />
            ) : (
              <Markdown text={shown} linkTo={linkTo} />
            )}
          </>
        }
        rail={hasContents && <Contents headings={headings} />}
      />
      <Buttons spec={spec} difference={difference} />
    </>
  );
}

/** Whether a text says itself what it's called, on top. */
const hasTitle = (text: string | undefined) =>
  text !== undefined && sectionsOf(text)[0]?.level === 1;

/** The biggest headings of a text, without the title on top. */
function headingsIn(text: string): Heading[] {
  const [first, ...others] = sectionsOf(text).filter(({ level }) => level > 0);
  const sections = first?.level === 1 || !first ? others : [first, ...others];
  const biggest = Math.min(...sections.map(({ level }) => level));
  return sections
    .filter(({ level }) => level === biggest)
    .map(({ id, title }) => ({ id, title: markUp(title) }));
}

/** Where it is, and since when it's like that. */
function About({ spec }: { spec: Opened }) {
  const { repo, path, changedAt, mark } = spec;
  return (
    <p className={styles.about}>
      <span>{repo.name}</span>
      <TextLink href={githubPageOf(repo, spec)} external>
        <span dir="auto">{markUp(path)}</span>
      </TextLink>
      {!mark && changedAt && (
        <time
          dateTime={changedAt.toISOString()}
          title={changedAt.toUTCString()}
        >
          Changed {agoAfter(changedAt)}
        </time>
      )}
    </p>
  );
}

const CantBeShown = ({ spec }: { spec: Opened }) => (
  <EmptyState icon="file" title="This spec can't be shown here">
    {spec.blob === null
      ? "What you last approved is too long, or GitHub doesn't have it any more."
      : `It has more than ${MOST_CHARACTERS.toLocaleString("en")} characters, or it isn't text. Read it on GitHub instead.`}
    {spec.mark === "new" &&
      " You can only accept what you can read here, so agents don't get it."}
  </EmptyState>
);

/**
 * What happened to it, and when. Everybody picks the name on their own commits,
 * "You" as well. So that name has a line of its own, which says where it's from.
 */
function Happened({
  spec: { by, changedAt },
  what,
  children,
}: {
  spec: Opened;
  what: string;
  children: ReactNode;
}) {
  return (
    <>
      <p className={styles.line}>
        It was {what}
        {changedAt && (
          <time
            dateTime={changedAt.toISOString()}
            title={changedAt.toUTCString()}
          >
            {" "}
            {whenOf(changedAt)}
          </time>
        )}
        . {children}
      </p>
      {by && (
        <p className={styles.line}>
          Author in the commit: <CommitAuthor by={by} />
        </p>
      )}
    </>
  );
}

/** "3h ago", and after a week "on Dec 12". */
function whenOf(date: Date): string {
  const when = agoAfter(date);
  return /(?:ago|now)$/.test(when) ? when : `on ${when}`;
}

/** For a new one: another one in its repo with exactly this text, which the owner approved. Mostly it's where this one was before. */
const twinOf = ({ mark, repoId, blob }: Opened, all: readonly Listed[]) =>
  mark === "new"
    ? all.find((one) => one.repoId === repoId && one.approvedBlob === blob)
    : undefined;

/** What's the matter with it, if anything is. */
function Why({
  spec,
  difference,
  twin,
}: {
  spec: Opened;
  difference: Difference | undefined;
  twin: Listed | undefined;
}) {
  const { repo, mark } = spec;
  if (repo.goneSince) {
    const last = new Date(repo.goneSince.getTime() + DAYS_GONE * DAY_MS);
    return (
      <Alert title="This repo is gone">
        GitHub doesn't show {repo.name} to Agent Tools any more. This is a copy
        of what was in it, and it's deleted on {dayOf(last)}.
      </Alert>
    );
  }
  if (mark === "changed") {
    return (
      <Alert title="Changed in the repo, not here">
        <Happened spec={spec} what="changed">
          {inWords(difference, spec)}
        </Happened>
      </Alert>
    );
  }
  if (mark === "new") {
    return (
      <Alert title="New in the repo">
        <Happened spec={spec} what="added">
          You haven't approved it yet.
          {twin && (
            <>
              {" "}
              It has the same text as{" "}
              <span dir="auto">{markUp(twin.path)}</span>, which you approved.
            </>
          )}
        </Happened>
      </Alert>
    );
  }
  return (
    mark === "deleted" && (
      <Alert title="Deleted in the repo">
        <Happened spec={spec} what="deleted">
          This is what you last approved.
        </Happened>
      </Alert>
    )
  );
}

const Alert = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className={styles.problem}>
    <InlineAlert tone="warning" title={title}>
      {children}
    </InlineAlert>
  </div>
);

function inWords(difference: Difference | undefined, { text }: Opened): string {
  if (!difference) {
    const why = "It can't be compared with what you last approved";
    return text === undefined
      ? `${why}.`
      : `${why}, because that can't be shown here any more. This is all of the new one.`;
  }
  const many = placesIn(difference);
  if (many === 0) {
    return "Only empty lines or the ends of lines aren't as you last approved them.";
  }
  const isOne = many === 1;
  return `${count(many, "place")} ${isOne ? "isn't" : "aren't"} as you last approved ${isOne ? "it" : "them"}.`;
}

/** Without a mark, there's nothing to decide, but maybe still something to say about the last press. */
function Buttons({
  spec,
  difference,
}: {
  spec: Opened;
  difference: Difference | undefined;
}) {
  const { mark, repo, place, blob, approved } = spec;
  if (repo.goneSince) return null;
  const canPutBack = !!mark && approved !== undefined && !repo.isArchived;
  const canAccept = canBeAccepted(spec, difference);
  const notes = [
    canPutBack &&
      `"Put it back" ${mark === "deleted" ? "adds the file again" : "changes the file"} in ${repo.name}.`,
    approved !== undefined &&
      repo.isArchived &&
      `${repo.name} is archived, so it can't be put back.`,
    mark === "new" && canAccept && "Agents get it once you accept it.",
    !!mark &&
      !canAccept &&
      "It can't be accepted here, because not all of it is shown. So agents keep getting what you last approved.",
  ];
  return (
    <Decide
      place={place}
      blob={blob ?? ""}
      canPutBack={canPutBack}
      canAccept={canAccept}
      isNew={mark === "new"}
      note={notes.filter(Boolean).join(" ")}
    />
  );
}
