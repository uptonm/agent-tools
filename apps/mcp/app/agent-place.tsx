import { Avatar } from "@agent-tools/design-kit";
import type { AgentIdentity } from "../db/agent-profiles";
import { isCliPlace } from "../db/sign-ins";
import { AgentIcon } from "../design/worker-provider";
import { Address, Name } from "./untrusted";

const SAYS_IT_IS = "Says it's";
const RETURNS_TO = "Returns to";

/**
 * Where an agent is, for every page that shows it next to its name. For an
 * agent of Clerk's that's the address that the owner's approval went to, and
 * it's proven. An agent that signed in from a machine has no such address: what
 * it has there is what it says about itself, which it chose like its name. So
 * that never stands alone. It has "Says it's" in front, in the same box, and
 * the two are cut together where the room ends. After the agent's name the
 * words go on as a sentence: "codex says it's the CLI on boris, as mike".
 *
 * Every page takes it from here, and none shows `returnsTo` with `Address`
 * itself. So no new page can leave the words out.
 */
export const AgentPlace = ({
  text,
  isWhole,
  isLabelled,
  isAfterName,
}: {
  text: string;
  /** For where the owner decides about it: see `Address`. */
  isWhole?: boolean;
  /** Where there's room to say "Returns to" in sight. Elsewhere only a screen reader hears "at". */
  isLabelled?: boolean;
  /** Where the agent's name is right before it, on the same line. */
  isAfterName?: boolean;
}) =>
  isCliPlace(text) ? (
    <Address
      text={text}
      isWhole={isWhole}
      says={isAfterName ? SAYS_IT_IS.toLowerCase() : SAYS_IT_IS}
    />
  ) : (
    <>
      <span className={isLabelled ? undefined : "ls-sr"}>
        {isLabelled ? RETURNS_TO : "at"}
      </span>{" "}
      <Address text={text} isWhole={isWhole} />
    </>
  );

/** Uses the picture bytes as the source, so changed bytes change the URL. */
export function AgentPortrait({
  name,
  picture,
  origin,
  model,
  fallback,
  size = 18,
  decorative = true,
}: {
  name?: string | null | undefined;
  picture?: string | null | undefined;
  origin?: string | null | undefined;
  model?: string | null | undefined;
  fallback?: Parameters<typeof AgentIcon>[0]["fallback"];
  size?: number;
  decorative?: boolean;
}) {
  if (picture?.startsWith("data:image/webp;base64,")) {
    return (
      <span
        aria-hidden={decorative || undefined}
        style={{
          display: "inline-flex",
          flexShrink: 0,
          verticalAlign: "middle",
        }}
      >
        <Avatar name={name ?? "Agent"} src={picture} size={size} square />
      </span>
    );
  }
  return (
    <AgentIcon origin={origin} model={model} fallback={fallback ?? "bot"} />
  );
}

/**
 * Who something is from, in a line of a list. "From" is for an address: with
 * it, what an agent says about itself would read as two sentences in one.
 */
export const FromAgent = ({ name, returnsTo, picture }: AgentIdentity) => (
  <>
    <AgentPortrait name={name} origin={returnsTo} picture={picture} />{" "}
    {!isCliPlace(returnsTo) && "From "}
    <Name text={name} /> <AgentPlace text={returnsTo} isAfterName />
  </>
);

/** The same as a row in a list of facts, where the label says which of the two it is. */
export const placeRow = (text: string) => ({
  label: isCliPlace(text) ? SAYS_IT_IS : RETURNS_TO,
  value: <Address text={text} isWhole />,
});
