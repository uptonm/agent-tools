import {
  Badge,
  Button,
  Card,
  EmptyState,
  InlineAlert,
  SectionHeader,
  SkeletonRows,
  TextLink,
} from "@agent-tools/design-kit";
import { Suspense } from "react";
import { requireOwner } from "../../../auth/clerk";
import { listReposOn } from "../../../db/repos-on";
import { Page, Stack } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { SubmitButton } from "../../../design/submit-button";
import { lengthOf, lineOf, MOST_RULES, RULES_FILE } from "../../../rules/files";
import {
  listChoices,
  lookAtRules,
  type RuleFile,
  readRules,
  versionOf,
  whyNotAccept,
} from "../../../rules/rules";
import { attempt } from "../../../server/attempt";
import { Changes } from "../../../texts/changes";
import { compare } from "../../../texts/compare";
import { Markdown } from "../../../texts/markdown";
import { lookAgain } from "./actions";
import { Decide, PickRepo } from "./forms";
import styles from "./page.module.css";

export const metadata = { title: "Rules and skills" };

const GITHUB_PAGE = "/connectors/github";

export default async function RulesPage({
  searchParams,
}: {
  searchParams: Promise<{ repo?: string }>;
}) {
  const userId = await requireOwner();
  const { repo } = await searchParams;
  return (
    <>
      <PageHeader title="Rules and skills" />
      <Page>
        <Suspense fallback={<SkeletonRows rows={6} />}>
          <All userId={userId} isPicking={repo === "change"} />
        </Suspense>
      </Page>
    </>
  );
}

/** The repos that can be picked, or why there are none. */
async function Choices({ userId }: { userId: string }) {
  let repos: Awaited<ReturnType<typeof listChoices>> = [];
  const tried = await attempt(async () => {
    repos = await listChoices(userId);
  }, "A look at the repos");
  if (!tried.ok)
    return (
      <InlineAlert tone="warning" title="GitHub couldn't be asked">
        {tried.error.message}
      </InlineAlert>
    );
  if (repos.length === 0)
    return (
      <EmptyState
        icon="lock"
        title="No private repo to pick"
        actions={
          <Button href={GITHUB_PAGE} variant="primary">
            Switch one on
          </Button>
        }
      >
        Agent Tools only sees the repos that are switched on under GitHub.
      </EmptyState>
    );
  return (
    <Card title="Pick the repo for your rules and skills" flush>
      <p className={styles.lead}>
        A private repo with rules.md at the top and one skills/NAME/SKILL.md for
        each skill. Only those that are switched on under{" "}
        <TextLink href={GITHUB_PAGE}>GitHub</TextLink> are listed.
      </p>
      <PickRepo repos={repos.map(({ id, name }) => ({ id, name }))} />
    </Card>
  );
}

async function All({
  userId,
  isPicking,
}: {
  userId: string;
  isPicking: boolean;
}) {
  if ((await listReposOn(userId)) === undefined)
    return (
      <EmptyState
        icon="compass"
        title="Connect GitHub first"
        actions={
          <Button href={GITHUB_PAGE} variant="primary">
            Connect GitHub
          </Button>
        }
      >
        Your rules and skills are files in a private repo of yours.
      </EmptyState>
    );
  const looked = await attempt(
    () => lookAtRules(userId),
    "A look at the rules repo",
  );
  const { repo, files } = await readRules(userId);
  if (!repo || isPicking) return <Choices userId={userId} />;
  const isGone =
    repo.goneSince !== null ||
    !(await listReposOn(userId))?.some(({ id }) => id === repo.repoId);
  if (isGone)
    return (
      <Stack>
        <InlineAlert tone="warning" title="No run gets your rules">
          {repo.name} isn't switched on for Agent Tools any more, or its GitHub
          App can't see it. Switch it on under GitHub, or pick another one.
        </InlineAlert>
        <Choices userId={userId} />
      </Stack>
    );
  const waiting = files.filter(({ mark }) => mark !== undefined);
  const rules = files.find(({ path }) => path === RULES_FILE);
  const skills = files.filter(
    (file) => file.skill !== undefined && file.approved !== undefined,
  );
  const problem = looked.ok ? repo.problem : looked.error.message;
  return (
    <Stack>
      <div className={styles.source}>
        <span>
          From{" "}
          <TextLink href={`https://github.com/${repo.name}`} external>
            {repo.name}
          </TextLink>
        </span>
        <form action={lookAgain}>
          <SubmitButton
            size="sm"
            variant="ghost"
            icon="refresh"
            working="Looking…"
          >
            Look again
          </SubmitButton>
        </form>
        <Button href="/rules?repo=change" size="sm" variant="ghost">
          Change repo
        </Button>
      </div>
      {problem && (
        <InlineAlert tone="warning" title="This may be out of date">
          {problem}
        </InlineAlert>
      )}
      {waiting.length > 0 && (
        <section className={styles.section} aria-label="What changed">
          <SectionHeader
            title="What changed"
            count={waiting.length}
            description="No run gets any of this until you accept it."
          />
          {waiting.map((file) => (
            <Change key={file.path} file={file} />
          ))}
        </section>
      )}
      <YourRules text={rules?.approved} />
      <section className={styles.section} aria-label="Your skills">
        <SectionHeader
          title="Your skills"
          count={skills.length}
          description="A run gets each name and line, and reads the whole of one when its work needs it."
        />
        {skills.length === 0 && (
          <p className={styles.none}>
            No accepted skill yet. Write skills/NAME/SKILL.md in the repo, or
            ask an agent to.
          </p>
        )}
        {skills.map(({ path, skill, approved = "" }) => (
          <Card key={path} title={skill}>
            <p className={styles.line}>{lineOf(approved)}</p>
            <details>
              <summary>The whole skill</summary>
              <Markdown text={approved} />
            </details>
          </Card>
        ))}
      </section>
    </Stack>
  );
}

const MARKS = { new: "New", changed: "Changed", deleted: "Deleted" } as const;

/** One file that isn't as the owner accepted it. */
function Change({ file }: { file: RuleFile }) {
  const { path, skill, mark, text, approved, blob, approvedBlob } = file;
  if (!mark) return null;
  return (
    <Card
      title={skill === undefined ? "Your rules" : `Skill: ${skill}`}
      actions={<Badge tone="warning">{MARKS[mark]}</Badge>}
    >
      <div className={styles.change}>
        <Changes difference={compare(approved ?? "", text ?? "")} />
        <Decide
          // Starts over for another text, so the box isn't ticked already.
          key={versionOf(file)}
          path={path}
          blob={blob ?? ""}
          version={versionOf(file)}
          canPutBack={approvedBlob !== null && approved !== undefined}
          whyNot={whyNotAccept(file)}
        />
      </div>
    </Card>
  );
}

function YourRules({ text = "" }: { text: string | undefined }) {
  const many = lengthOf(text);
  const of = `${many.toLocaleString("en-US")} of ${MOST_RULES.toLocaleString("en-US")} characters`;
  return (
    <section className={styles.section} aria-label="Your rules">
      <SectionHeader
        title="Your rules"
        description={`Every run gets all of them. ${of}.`}
      />
      {many >= MOST_RULES && (
        <InlineAlert tone="warning" title="Your rules are full">
          What's longer is a skill, or goes into a repo's AGENTS.md.
        </InlineAlert>
      )}
      {many > 0 ? (
        <Card>
          <Markdown text={text} />
        </Card>
      ) : (
        <p className={styles.none}>
          No accepted rules yet. Write rules.md in the repo, or ask an agent to.
        </p>
      )}
    </section>
  );
}
