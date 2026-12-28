import { Badge, InlineAlert, InlineCode } from "@agent-tools/design-kit";
import type { FoundTool } from "../../../calls/run-tool";
import { TitledCard } from "../../../design/titled-card";
import { Untrusted } from "../../untrusted";

function asText(value: unknown, json: boolean): string {
  if (typeof value !== "string") return JSON.stringify(value, null, 2);
  if (!json) return value;
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
}

const WHERE = { path: "path", query: "query", body: "body" } as const;

export function ApiDetails({
  found: { toolbox, tool },
  input,
  preview,
}: {
  found: FoundTool;
  input: unknown;
  preview?: string | undefined;
}) {
  const details = tool.apiDetails;
  if (!details) return null;
  let request: string | undefined;
  try {
    request = details.requestOf(input);
  } catch {
    /* The refusal on the page explains why. */
  }
  const given = Object(input) as Readonly<Record<string, unknown>>;
  const leftOut = details.inputs.filter(
    ({ name }) => given[name] === undefined,
  );
  return (
    <>
      <p className="ls-help">
        From {toolbox.label}'s API. Nobody made this tool by hand. Group:{" "}
        {details.groupLabel}.
      </p>
      {details.authentication && <p>Uses {details.authentication}</p>}
      {tool.careful && (
        <p>
          <Badge tone="warning">{tool.careful}</Badge>
        </p>
      )}
      {request && (
        <TitledCard title="Request">
          <Untrusted text={request} whole />
        </TitledCard>
      )}
      {details.inputs.map(
        ({ name, wireName, at, description, secret, type }) => {
          const value = given[name];
          if (value === undefined) return null;
          return (
            <TitledCard
              title={
                <>
                  <InlineCode>{wireName ?? name}</InlineCode>
                  {` · ${WHERE[at]}`}
                </>
              }
              key={`${at}:${name}`}
            >
              {description && (
                <p className="ls-help" style={{ overflowWrap: "anywhere" }}>
                  {description}
                </p>
              )}
              {secret ? (
                <p>A secret with {String(value).length} characters.</p>
              ) : (
                <Untrusted
                  text={asText(
                    tool.inputForApproval
                      ? tool.inputForApproval(name, value, given)
                      : value,
                    type === "array" || type === "object",
                  )}
                  whole
                />
              )}
            </TitledCard>
          );
        },
      )}
      {leftOut.length > 0 && (
        <p className="ls-help">
          Left out:{" "}
          {leftOut.map(({ name, wireName, at }, index) => (
            <span key={`${at}:${name}`}>
              {index > 0 ? ", " : ""}
              <InlineCode>{wireName ?? name}</InlineCode>
              {` (${WHERE[at]})`}
            </span>
          ))}
          .
        </p>
      )}
      <TitledCard title="What's there now">
        {preview !== undefined ? (
          <Untrusted
            text={details.previewForApproval?.(preview, given) ?? preview}
            whole
          />
        ) : (
          <p>
            {details.hasCurrent
              ? "The current answer was not saved."
              : "The API has no call that shows it."}
          </p>
        )}
      </TitledCard>
      {details.missing.length > 0 && (
        <InlineAlert tone="warning">
          Needs {details.missing.join(", ")}.
        </InlineAlert>
      )}
    </>
  );
}
