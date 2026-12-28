import { EmptyState, InlineAlert, TextLink } from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { requireOwner } from "../../../../auth/clerk";
import { DAYS_GONE } from "../../../../db/repo-texts";
import { PageTitle, PageWithRail } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { pathOfSpec, placeFrom } from "../../../../repo-texts/address";
import { list, type Opened, open } from "../../../../repo-texts/read";
import { reviewSnapshot } from "../../../../repo-texts/review";
import { specsOf } from "../../../../repo-texts/specs";
import { agoAfter, dayOf } from "../../../../server/time";
import { markUp } from "../../../../texts/hidden";
import { Markdown } from "../../../../texts/markdown";
import { MOST_CHARACTERS } from "../../../../texts/paragraphs";
import { sectionsOf } from "../../../../texts/sections";
import { livePage } from "../../live-page";
import { githubPageOf, linksIn } from "../address";
import { LookAgain, lookNow } from "../look-again";
import { reviewQueue } from "../review-queue";
import { changePath, decodeSpec } from "../spec-links";
import { Contents, type Heading, Where } from "./contents";
import styles from "./page.module.css";
import { SpecReader } from "./reader";
import { Review, SameText } from "./review";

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
const identity = (parts: string[]) =>
  parts.length === 1 ? decodeSpec(parts[0] ?? "") : placeFrom(parts);
const nameOf = (spec: Opened) => spec.approvedHeading ?? "Spec";

export async function generateMetadata({ params }: Props) {
  const userId = await requireOwner();
  const spec = await find(userId, identity((await params).place));
  return { title: spec ? nameOf(spec) : "Spec" };
}

/** One spec, to read. When it isn't what the owner last approved, also what's different, and what they can do about that. */
async function SpecPage({ params, searchParams }: Props) {
  const userId = await requireOwner();
  const place = identity((await params).place);
  let spec = await find(userId, place);
  const isNew = !spec && place !== undefined;
  const accepted = (await params).place.length === 1;
  if (isNew && !accepted) {
    // Somebody may have pushed it a moment ago.
    await lookNow(userId);
    spec = await open(specsOf(userId), "owner", place);
  }
  if (!spec) notFound();
  const all = await list(specsOf(userId), "owner");
  const name = nameOf(spec);
  const review = (await searchParams)?.review === "1";
  if (accepted && !review) {
    const text = spec.mark ? spec.approved : spec.text;
    if (spec.approvedBlob === null || text === undefined)
      return (
        <>
          <PageHeader
            title={name}
            parents={[{ label: "Specs", href: "/specs" }]}
          />
          <EmptyState
            title={
              spec.approvedBlob === null
                ? "No accepted version"
                : "Accepted text unavailable"
            }
            icon="file"
          >
            {spec.mark && !spec.repo.goneSince && (
              <TextLink href={changePath(spec)}>
                Review the repository change
              </TextLink>
            )}
          </EmptyState>
        </>
      );
    return (
      <SpecReader
        accepted
        spec={{ ...spec, text }}
        userId={userId}
        all={all.filter((file) => file.approvedBlob !== null)}
        name={name}
      >
        <Suspense>
          <LookAgain userId={userId} />
        </Suspense>
      </SpecReader>
    );
  }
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
  const snapshot = reviewSnapshot(spec);
  if (snapshot?.details) {
    return (
      <Review
        spec={spec}
        name={name}
        details={snapshot.details}
        version={snapshot.version}
        queue={await reviewQueue(userId, all)}
      >
        {!isNew && (
          <Suspense>
            <LookAgain userId={userId} />
          </Suspense>
        )}
        <SameText spec={spec} all={all} />
      </Review>
    );
  }
  const linkTo = linksIn(spec, all);
  const { text, approved, mark } = spec;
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
            <Why spec={spec} />
            {!hasTitle(shown) && <PageTitle title={name} />}
            <About spec={spec} />
            {shown === undefined ? (
              <CantBeShown spec={spec} />
            ) : (
              <Markdown text={shown} linkTo={linkTo} />
            )}
          </>
        }
        rail={hasContents && <Contents headings={headings} />}
      />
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

function Why({ spec: { repo } }: { spec: Opened }) {
  if (!repo.goneSince) return null;
  const last = new Date(repo.goneSince.getTime() + DAYS_GONE * DAY_MS);
  return (
    <div className={styles.problem}>
      <InlineAlert tone="warning" title="This repo is gone">
        GitHub doesn't show {repo.name} to Agent Tools any more. This is a copy
        of what was in it, and it's deleted on {dayOf(last)}.
      </InlineAlert>
    </div>
  );
}

export default livePage("specs", SpecPage, "GitHub");
