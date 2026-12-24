import { connectors } from "@agent-tools/catalog";
import { soundTypeOf } from "@agent-tools/internal";
import { describeRequest } from "../../../approvals/decide";
import { isFileInput } from "../../../approvals/file-input";
import { attempt } from "../../../attempt";
import { HOURS_TO_DECIDE, type SavedRequest } from "../../../db/approvals";
import { SubmitButton } from "../../../design/submit-button";
import { type FoundTool, findToolIn } from "../../../run-tool";
import { lengthOf } from "../../../time";
import { isFolded, Untrusted } from "../../untrusted";
import { approveRequest, denyRequest } from "./actions";

const HOUR_MS = 3_600_000;

interface Value {
  name: string;
  text: string;
  isFile: boolean;
}

const textOf = (value: unknown): string =>
  typeof value === "string" ? value : JSON.stringify(value);

/** What the agent called the tool with, and what the tool has for the rest. */
function readInputs(
  { input }: SavedRequest,
  { inputSchema }: FoundTool["tool"],
) {
  const { confirm: _, ...given } = Object(input) as Record<string, unknown>;
  const values: Value[] = Object.entries(given).map(([name, value]) => ({
    name,
    text: textOf(value),
    isFile: isFileInput(inputSchema, name),
  }));
  const rest = Object.entries(inputSchema.properties ?? {})
    .filter(([name]) => name !== "confirm" && !(name in given))
    .map(([name, property]) => ({ name, ...Object(property) }));
  const defaults: { name: string; default: unknown }[] = rest.filter(
    (each) => each.default !== undefined,
  );
  const leftOut: { name: string; description?: string }[] = rest.filter(
    (each) => each.default === undefined,
  );
  return { values, defaults, leftOut };
}

function FileValue({ id, name, text }: { id: string } & Value) {
  const bytes = Buffer.from(text, "base64");
  const { extension } = soundTypeOf(bytes) ?? {};
  return (
    <>
      A file of {Math.ceil(bytes.length / 1000).toLocaleString("en")} KB.{" "}
      {extension ? `Its type is ${extension}.` : "Its type is unknown."}{" "}
      <a href={`/approvals/${id}/file/${name}`} download>
        Download it to check
      </a>
    </>
  );
}

/** Everything the owner has to know about a request, before what they can do about it. */
function Details({
  request,
  found: { connector, tool },
  action,
  preview,
}: {
  request: SavedRequest;
  found: FoundTool;
  action?: string | undefined;
  preview?: string | undefined;
}) {
  const { id, agentName, agentReturnsTo } = request;
  const { values, defaults, leftOut } = readInputs(request, tool);
  return (
    <dl>
      <dt>Asked by</dt>
      <dd>
        <Untrusted text={agentName} />{" "}
        <small>
          Agent at <Untrusted text={agentReturnsTo} />
        </small>
      </dd>
      {action !== undefined && (
        <>
          <dt>Wants to</dt>
          <dd>
            <Untrusted text={action} />
          </dd>
        </>
      )}
      {preview !== undefined && (
        <>
          <dt>What it would change, as things are now</dt>
          <dd>
            <Untrusted text={preview} />
          </dd>
        </>
      )}
      <dt>Tool</dt>
      <dd>
        <code>{tool.name}</code>
        {connector.runsOn === "home-box" &&
          ". It runs at home, and nobody looked up what is there now."}
      </dd>
      {values.map((value) => (
        <div key={value.name}>
          <dt>
            <code>{value.name}</code>
          </dt>
          <dd>
            {value.isFile ? (
              <FileValue id={id} {...value} />
            ) : (
              <Untrusted text={value.text} />
            )}
          </dd>
        </div>
      ))}
      {defaults.map((each) => (
        <div key={each.name}>
          <dt>
            <code>{each.name}</code>
          </dt>
          <dd>
            {textOf(each.default)}{" "}
            <small>The agent left this out, so it's the default.</small>
          </dd>
        </div>
      ))}
      {leftOut.length > 0 && (
        <>
          <dt>Left out by the agent</dt>
          <dd>
            <details>
              <summary>{leftOut.map(({ name }) => name).join(", ")}</summary>
              <ul>
                {leftOut.map(({ name, description }) => (
                  <li key={name}>
                    <code>{name}</code>: {description}
                  </li>
                ))}
              </ul>
            </details>
          </dd>
        </>
      )}
    </dl>
  );
}

/** The names of what can't be seen in full without opening it. */
function outOfSight(
  values: Value[],
  { action, preview = "" }: { action: string; preview: string | undefined },
): string[] {
  return [
    ...(isFolded(action) ? ["what it wants to do"] : []),
    ...(isFolded(preview) ? ["what it would change"] : []),
    ...values
      .filter(({ text, isFile }) => isFile || isFolded(text))
      .map(({ name }) => name),
  ];
}

/** A request to decide about. Nothing, when it can't run any more. */
export async function WaitingRequest({ request }: { request: SavedRequest }) {
  let description: Awaited<ReturnType<typeof describeRequest>>;
  const tried = await attempt(async () => {
    description = await describeRequest(request);
  });
  const found = findToolIn(connectors, request.tool);
  if (!found || (tried.ok && !description)) return null;
  const { id, createdAt } = request;
  const { values } = readInputs(request, found.tool);
  const hidden = description ? outOfSight(values, description) : [];
  const age = Date.now() - createdAt.getTime();
  return (
    <section>
      <h2>{found.connector.label}</h2>
      <Details
        request={request}
        found={found}
        action={description?.action}
        preview={description?.preview}
      />
      <p>
        Asked {lengthOf(age)} ago. Runs out in{" "}
        {lengthOf(HOURS_TO_DECIDE * HOUR_MS - age)}.
      </p>
      {!tried.ok && (
        <>
          <p>It can't be approved as things are now:</p>
          <Untrusted text={tried.error.message} />
        </>
      )}
      {hidden.length > 0 && (
        <p>
          <strong>
            Not shown in full above: {hidden.join(", ")}. Open it before you
            approve.
          </strong>
        </p>
      )}
      <div className="decision">
        {description && (
          <form action={approveRequest}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="seen" value={description.seen} />
            <SubmitButton working="Running...">Approve</SubmitButton>
          </form>
        )}
        <form action={denyRequest}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton working="Denying...">Deny</SubmitButton>
        </form>
      </div>
    </section>
  );
}

/** An approved call without an answer. There's nothing left to press. */
export function UnsureRequest({ request }: { request: SavedRequest }) {
  // Also when the server stopped offering the service since.
  const found = findToolIn(connectors, request.tool);
  const started = lengthOf(Date.now() - request.changedAt.getTime());
  return (
    <section>
      <h3>{found?.connector.label ?? request.tool}</h3>
      <p>
        {request.status === "running"
          ? `Started ${started} ago, and still running. If the server stopped, this page will say so in a few minutes.`
          : "The server stopped before it had an answer. This may have been done, so check before you approve the same again."}
      </p>
      {found && <Details request={request} found={found} />}
    </section>
  );
}
