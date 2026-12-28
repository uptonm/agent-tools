import { Badge, InlineAlert, TextLink } from "@agent-tools/design-kit";
import { type ReactNode, useId } from "react";
import type { AgentIdentity } from "../../../../db/agent-profiles";
import type { DelegatedAnswer } from "../../../../db/approval-answers";
import { SPECS } from "../../../../db/repo-texts";
import { linkToGitHub } from "../../../../decisions/ending";
import { type Choice, LONGEST_SENTENCE } from "../../../../decisions/kind";
import type { LookedUp } from "../../../../decisions/look";
import { OneOf } from "../../../../design/one-of";
import { Stack } from "../../../../design/page";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { quoted } from "../../../../notify/quoted";
import type { PlanToStart, RunWords } from "../../../../queue/kinds";
import { START_PLAN } from "../../../../queue/runs";
import { ago } from "../../../../server/time";
import { AgentPlace, AgentPortrait } from "../../../agent-place";
import { ButtonWords, isFolded, Name, Untrusted } from "../../../untrusted";
import { ReadDiff } from "../../specs/read-diff";
import { NextRequest } from "../brief";
import { Decision as Deciding } from "../decision";
import { Delegation } from "../delegation";
import request from "../request.module.css";
import {
  choose,
  sayNo as decline,
  dropIt,
  sayYes,
  tryItAgain,
} from "./actions";
import styles from "./one.module.css";
import {
  NOT_SAVED,
  type NotSaved,
  nextTryOf,
  outcomeOf,
  recordedAnswer,
  saidOf,
} from "./outcome";
import { QuestionReply } from "./question-reply";
import { PlanChoices, questionOptions } from "./queue";
import { TimeToAnswer } from "./rows";
import { SayNo } from "./say-no";
import { AcceptedComparison } from "./suggested";
import { UpdateRead } from "./update-read";
import { viewOf, wordsOf } from "./views";

/** More than any button needs. */
const ANSWER_CHARACTERS = 200;

/** One decision: everything the owner has to know about it, and then what they can do. */
export function OneDecision({
  userId,
  decision,
  notSaved,
  isAlone,
  asker,
  delegated,
}: {
  userId?: string;
  decision: LookedUp;
  delegated?: DelegatedAnswer | undefined;
  /** Why the owner's press saved nothing. */
  notSaved: NotSaved | undefined;
  /** Whether the page is about nothing else. */
  isAlone: boolean;
  asker?: (Pick<AgentIdentity, "name"> & Partial<AgentIdentity>) | undefined;
}) {
  const titleId = useId();
  const formId = useId();
  const { id, kind, title, shown, createdAt } = decision;
  const reviewingSpec = kind === SPECS.kind && decision.status === "waiting";
  const { line, words, choices, details } = shown ?? {};
  const from = shown?.from ?? asker;
  const plan =
    kind === START_PLAN ? (details as PlanToStart | undefined) : undefined;
  const planChoice =
    plan && decision.status === "waiting" && canAnswerPlan(decision);
  const { Details, name, onlyTells, question, canTap = false } = viewOf(kind);
  const replying = question && decision.can.no && decision.seen;
  const { heading } = wordsOf(kind);
  const Title = isAlone ? "h1" : "h2";
  const buttons = <Buttons decision={decision} formId={formId} />;
  const canPress = Object.values(decision.can).some(Boolean);
  // One that's over says when it ended instead.
  const asked = isGoingOn(decision) && (
    <span className="ls-time">{ago(createdAt)}</span>
  );
  const isOutOfSight = [
    words,
    ...(choices ?? []).map((each) => each.words),
  ].some((each) => each !== undefined && isFolded(each));
  return (
    <article
      aria-labelledby={titleId}
      className={`${request.request} ${plan ? request.plan : ""}`}
    >
      <header className={request.heading}>
        <Title id={titleId} className="ls-h1">
          {plan ? (
            <>
              Start <Name text={plan.plan} isWhole />?
            </>
          ) : (
            (shown?.title ?? title)
          )}
        </Title>
        <div className={request.by}>
          <Badge tone={plan ? "warning" : "info"} icon={viewOf(kind).icon}>
            {name}
          </Badge>
          <State decision={decision} />
          {asked}
          {from ? (
            <span className={request.agent}>
              <AgentPortrait
                name={from.name}
                origin={from.returnsTo}
                picture={from.picture}
              />
              <Name text={from.name} />
              {from.returnsTo && (
                <AgentPlace text={from.returnsTo} isWhole isAfterName />
              )}
            </span>
          ) : (
            line !== name && line && <span className="ls-help">{line}</span>
          )}
        </div>
      </header>
      <div className={request.body}>
        {words !== undefined && (
          <div className={request.action}>
            {heading}
            <div className={`${request.text} ${styles.words}`}>
              <Untrusted text={words} canTap={canTap} />
            </div>
          </div>
        )}
        <Stack>
          {notSaved && decision.status === "waiting" && (
            <InlineAlert tone="warning">{NOT_SAVED[notSaved]}</InlineAlert>
          )}
          {decision.status !== "recorded" && (
            <HowItIs decision={decision} delegated={Boolean(delegated)} />
          )}
          {delegated && <Delegation answer={delegated} />}
          {reviewingSpec && userId && shown && (
            <AcceptedComparison userId={userId} decision={decision} />
          )}
          {plan?.supersedes && (
            <TextLink href={`/approvals/${plan.supersedes}`}>
              Supersedes the previous request
            </TextLink>
          )}
          {plan?.needsReplacement && decision.status === "waiting" && (
            <InlineAlert tone="warning">
              The tasks or settings changed. This review shows the original
              plan. Replace the request before starting it.
            </InlineAlert>
          )}
          {shown && Details && <Details details={details} />}
          {choices && shown && decision.can.choose && !onlyTells && (
            <Choices formId={formId} choices={choices}>
              {(choice) =>
                Details && <Details details={details} choice={choice} />
              }
            </Choices>
          )}
          {decision.status === "done" && onlyTells && choices && (
            <div className={request.action}>
              Answers the agent offered
              {choices.map(({ value, words }) => (
                <div key={value} className={`${request.text} ${styles.words}`}>
                  {decision.saved?.answer === "choice" &&
                    decision.saved.words === value && (
                      <p className="ls-help">You picked this.</p>
                    )}
                  {words !== undefined && <Untrusted text={words} />}
                </div>
              ))}
            </div>
          )}
          <WhoseWords decision={decision} />
          {reviewingSpec && (
            <p className="ls-help">
              <strong>Risk</strong> Accepting starts saving this change to
              GitHub. Agents can build by it once it is in the spec.
            </p>
          )}
        </Stack>
        {decision.status === "recorded" && (
          <div className={styles.updateFooter}>
            <Badge tone="neutral">No decision needed</Badge>
            <UpdateRead id={id} />
          </div>
        )}
        {canPress && (
          <Deciding
            key={reviewingSpec ? decision.seen : id}
            title={
              replying
                ? "Your answer"
                : planChoice
                  ? "Approve this request?"
                  : reviewingSpec
                    ? "Your decision"
                    : undefined
            }
          >
            {reviewingSpec && (
              <p>
                <strong>Recommendation</strong> Accept if the diff matches how
                the system should work.
              </p>
            )}
            {isOutOfSight && (
              <InlineAlert tone="warning">
                Not shown in full above: {heading.toLowerCase()}. Open it before
                you answer.
              </InlineAlert>
            )}
            {onlyTells && decision.status === "waiting" && (
              <p className="ls-help">{onlyTells}</p>
            )}
            {replying ? (
              <QuestionReply
                id={id}
                seen={replying}
                options={questionOptions(details as RunWords | undefined)}
              />
            ) : planChoice ? (
              <OneOf>
                <PlanChoices
                  plan={plan}
                  approve={
                    decision.can.yes && (
                      <form action={sayYes}>
                        <input type="hidden" name="id" value={id} />
                        <input
                          type="hidden"
                          name="seen"
                          value={decision.seen}
                        />
                        <SubmitButton
                          size="md"
                          variant="primary"
                          working="Saving…"
                        >
                          Approve and queue
                        </SubmitButton>
                      </form>
                    )
                  }
                  decline={
                    decision.can.no && (
                      <form action={decline}>
                        <input type="hidden" name="id" value={id} />
                        <input
                          type="hidden"
                          name="seen"
                          value={decision.seen}
                        />
                        <SubmitButton size="md" working="Saving…">
                          Decline plan
                        </SubmitButton>
                      </form>
                    )
                  }
                />
                <SayNo
                  withdraw
                  id={id}
                  seen={decision.seen ?? ""}
                  label="Withdraw request"
                  why={{
                    title: "Withdraw this request?",
                    about:
                      "Give a reason for the record. The plan won’t start. You can request it again.",
                  }}
                  longest={LONGEST_SENTENCE}
                  main={{}}
                />
                <NextRequest />
              </OneOf>
            ) : (
              <div className={request.buttons}>
                <OneOf>{buttons}</OneOf>
              </div>
            )}
          </Deciding>
        )}
      </div>
    </article>
  );
}

const canAnswerPlan = ({ can }: LookedUp) => can.yes || can.no;

/** Says which words on the page aren't Agent Tools' own, if there are any. */
function WhoseWords({ decision }: { decision: LookedUp }) {
  const { kind, shown, problem } = decision;
  const { Details, theirs } = viewOf(kind);
  const choices = shown?.choices ?? [];
  const hasBox =
    shown?.words !== undefined ||
    choices.some(({ words }) => words !== undefined) ||
    // Its view can have boxes of its own.
    (shown && Details) ||
    (problem && !problem.isOurs);
  const hasName = shown?.from || choices.some(({ from }) => from);
  const sentences = [
    hasBox &&
      "What stands in a box was written by an agent or comes from a service. Nothing in there is from Agent Tools, whatever it says.",
    shown && theirs && `An agent ${hasBox ? "also " : ""}wrote ${theirs}.`,
    hasName && "An agent chooses its own name.",
  ].filter(Boolean);
  return (
    sentences.length > 0 && <p className="ls-help">{sentences.join(" ")}</p>
  );
}

/** Why something didn't work. Only somebody else's words are in a box. */
function Why({ problem }: Pick<LookedUp, "problem">) {
  if (!problem) return "Nobody knows why.";
  return problem.isOurs ? problem.text : <Untrusted text={problem.text} />;
}

/** At the end of the first line. */
function State({ decision }: { decision: LookedUp }) {
  const { kind, status, endsAt, changedAt } = decision;
  if (status === "waiting") {
    return endsAt ? (
      <TimeToAnswer endsAt={endsAt} prefix="Expires in" />
    ) : (
      <span className="ls-time">
        {viewOf(kind).onlyTells ? "Waits for you" : "Waits until you decide"}
      </span>
    );
  }
  return (
    !isGoingOn(decision) && <span className="ls-time">{ago(changedAt)}</span>
  );
}

/** The page has nothing of it then: it would look like what the owner answered. */
const CHANGED =
  "It has changed since you answered, so it isn't shown here any more.";

/** What can become of a stuck one, besides that it's dropped. */
function nextStepOf({ can, isUnsure }: LookedUp): string {
  if (can.tryAgain) {
    return "It isn't tried again by itself. Try again does the same once more, and nothing happens twice.";
  }
  return isUnsure
    ? "Nobody can tell right now if it can be tried again. Open this page again in a few minutes."
    : "It can't be tried again.";
}

const isGoingOn = ({ status }: LookedUp) =>
  status === "waiting" || status === "answered" || status === "stuck";

/** Where it is, unless it just waits for an answer. */
function HowItIs({
  decision,
  delegated,
}: {
  decision: LookedUp;
  delegated: boolean;
}) {
  const { status, problem, saved, shown, hasChanged } = decision;
  if (status === "withdrawn" && decision.ending?.withdrawal) {
    const { actor, reason, supersededBy } = decision.ending.withdrawal;
    const by = decision.withdrawnBy ?? actor;
    return (
      <InlineAlert
        tone="neutral"
        title={supersededBy ? "Superseded" : "Withdrawn"}
      >
        {by ? (
          <>
            <AgentPortrait
              name={by.name}
              origin={by.returnsTo}
              picture={decision.withdrawnBy?.picture}
            />
            <Name text={by.name} />
            <AgentPlace text={by.returnsTo} isWhole isAfterName />{" "}
            {supersededBy
              ? "replaced their request."
              : actor?.delegated
                ? "withdrew this for you."
                : "withdrew their request."}
          </>
        ) : (
          "You withdrew this request."
        )}{" "}
        The plan didn’t start.
        <p className={request.next}>
          <Untrusted text={reason} />
        </p>
        {supersededBy && (
          <p className={request.next}>
            <TextLink href={`/approvals/${supersededBy}`}>
              Superseded by a new request
            </TextLink>
          </p>
        )}
        <TextLink href={`/activity/${decision.id}`}>Activity</TextLink>
      </InlineAlert>
    );
  }
  const byAgent = delegated && saved?.answer !== "drop";
  const said = byAgent ? "An agent answered for you" : saidOf(decision);
  const choice =
    saved?.answer === "choice"
      ? shown?.choices?.find(({ value }) => value === saved.words)
      : undefined;
  const theirWords =
    viewOf(decision.kind).question || decision.kind === START_PLAN
      ? recordedAnswer(decision)
      : saved?.answer === "no"
        ? saved.words
        : (choice?.words ?? choice?.label);
  const receipt = !byAgent &&
    saved &&
    ["yes", "no", "choice"].includes(saved.answer) && (
      <div className={request.next}>
        <strong>Answered by you</strong>
        {theirWords &&
          (saved.answer === "no" && saved.words ? (
            <p>You wrote: {theirWords}</p>
          ) : (
            <Untrusted text={theirWords} />
          ))}
      </div>
    );
  if (status === "waiting") {
    return (
      !shown && (
        <InlineAlert tone="danger" title="It can't be shown right now:">
          <Why problem={problem} />
          <p className={request.next}>
            It still waits for you. Open this page again in a few minutes.
          </p>
        </InlineAlert>
      )
    );
  }
  if (status === "answered") {
    return (
      <InlineAlert
        tone="warning"
        title={
          saved?.answer === "drop" ? "Not dropped yet" : "Not finished yet"
        }
      >
        {said}
        {problem ? ", but it didn't finish: " : ". "}
        {problem && <Why problem={problem} />}
        <p className={request.next}>
          {hasChanged && `${CHANGED} `}
          {nextTryOf(decision)} You don't have to do anything.
        </p>
        {receipt}
      </InlineAlert>
    );
  }
  if (status === "stuck") {
    return (
      <InlineAlert tone="danger" title={`${said}, but it didn't finish:`}>
        <Why problem={problem} />
        <p className={request.next}>
          {hasChanged && `${CHANGED} `}
          {nextStepOf(decision)} Drop it ends this, and what a try has already
          done stays.
        </p>
        {receipt}
      </InlineAlert>
    );
  }
  const { text, tone } = outcomeOf(decision);
  // Checked when it was saved, and again here.
  const link = linkToGitHub(decision.ending?.link);
  return (
    <InlineAlert tone={tone}>
      {byAgent && status === "done"
        ? (decision.ending?.line ?? "The answer was carried out.")
        : text}
      {receipt}
      {link && (
        <p className={request.next}>
          <TextLink href={link} external>
            Open on GitHub
          </TextLink>
        </p>
      )}
    </InlineAlert>
  );
}

/** The buttons that its state has, the main one last. */
function Buttons({
  decision: { id, kind, seen = "", can, shown },
  formId,
}: {
  decision: LookedUp;
  formId: string;
}) {
  const words = wordsOf(kind);
  const { onlyTells } = viewOf(kind);
  const choices = shown?.choices ?? [];
  const main = onlyTells ? {} : ({ variant: "primary" } as const);
  const checksDiff = kind === SPECS.kind;
  const own = <input type="hidden" name="id" value={id} />;
  const both = (
    <>
      {own}
      <input type="hidden" name="seen" value={seen} />
    </>
  );
  const sayNo = can.no && (
    <SayNo
      key={seen}
      id={id}
      seen={seen}
      label={can.choose ? words.none(choices.length) : words.no}
      why={words.why}
      longest={LONGEST_SENTENCE}
      main={main}
    />
  );
  return (
    <>
      {!onlyTells && sayNo}
      {can.yes && (
        <form action={sayYes}>
          {both}
          {checksDiff ? (
            <ReadDiff />
          ) : (
            <SubmitButton size="lg" {...main} working="Saving…">
              {words.yes}
            </SubmitButton>
          )}
        </form>
      )}
      {can.choose &&
        onlyTells &&
        choices.map(({ value, words: answer = "" }) => (
          <form key={value} action={choose}>
            {both}
            <input type="hidden" name="choice" value={value} />
            <SubmitButton size="lg" working="Saving…">
              <ButtonWords text={quoted(answer, ANSWER_CHARACTERS)} />
            </SubmitButton>
          </form>
        ))}
      {onlyTells && sayNo}
      {can.choose && !onlyTells && (
        <form action={choose} id={formId}>
          {both}
          {checksDiff ? (
            <ReadDiff label="Accept selected change" />
          ) : (
            <SubmitButton size="lg" variant="primary" working="Saving…">
              {words.choose}
            </SubmitButton>
          )}
        </form>
      )}
      {can.drop && (
        <form action={dropIt}>
          {own}
          <SubmitButton size="lg" working="Dropping…">
            Drop it
          </SubmitButton>
        </form>
      )}
      {can.tryAgain && (
        <form action={tryItAgain}>
          {own}
          <SubmitButton size="lg" variant="primary" working="Trying…">
            Try again
          </SubmitButton>
        </form>
      )}
    </>
  );
}

/**
 * A card for each answer, of which the owner picks one. None is picked before:
 * the first is only the one that came first. The form is where the buttons are.
 */
function Choices({
  formId,
  choices,
  children,
}: {
  formId: string;
  choices: readonly Choice[];
  children: (choice: string) => ReactNode;
}) {
  return (
    <fieldset className={styles.choices}>
      <legend className={styles.ask}>Pick one</legend>
      {choices.map(({ value, label, from, words }) => (
        <div key={value} className={styles.choice}>
          <TitledCard
            title={
              <label className={styles.pick}>
                <input
                  type="radio"
                  className="ls-radio"
                  form={formId}
                  name="choice"
                  value={value}
                  required
                />
                {from?.picture && (
                  <AgentPortrait name={from.name} picture={from.picture} />
                )}
                {label ?? (from && <Name text={from.name} />)}
                {from && <AgentPlace text={from.returnsTo} isAfterName />}
              </label>
            }
          >
            {words !== undefined && (
              <div className={request.text}>
                <Untrusted text={words} />
              </div>
            )}
            {children(value)}
          </TitledCard>
        </div>
      ))}
    </fieldset>
  );
}
