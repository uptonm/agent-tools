import { TextLink } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { Changes } from "../../../texts/changes";
import type { Difference } from "../../../texts/compare";
import { spelledOut } from "../../../texts/hidden";
import { Markdown } from "../../../texts/markdown";
import type { FeedbackTarget } from "./feedback";
import { canShowLines } from "./line-safety";
import { LineViewer } from "./line-viewer";

export { canShowLines } from "./line-safety";

export function FileComparison({
  difference,
  target,
  source,
}: {
  source?: ReactNode;
  difference: Difference;
  target?: FeedbackTarget | undefined;
}) {
  const paragraphs = <Changes difference={difference} />;
  if (!target) return paragraphs;
  const showLines = canShowLines(difference);
  return (
    <LineViewer
      key={target.version}
      source={
        target.review ? (
          <TextLink href={target.review.url} external>
            On GitHub
          </TextLink>
        ) : (
          source
        )
      }
      target={{ ...target, place: spelledOut(target.place) }}
      before={showLines ? difference.before : ""}
      after={showLines ? difference.after : ""}
      rendered={
        difference.after ? (
          <Markdown text={difference.after} isInRequest />
        ) : (
          <p className="ls-help">This change deletes the file.</p>
        )
      }
    >
      {paragraphs}
    </LineViewer>
  );
}
