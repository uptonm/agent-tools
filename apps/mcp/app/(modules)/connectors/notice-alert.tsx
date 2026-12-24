import { InlineAlert, TextLink } from "@agent-tools/design-kit";
import type { Notice } from "./notice";

/** What just happened, from the action that led here. */
export function NoticeAlert({ notice }: { notice: Notice }) {
  const { text, link, tone } = notice;
  return (
    // A screen reader says it by itself. The kit's own role only does that for danger.
    <div role={tone === "danger" ? undefined : "status"}>
      <InlineAlert tone={tone}>
        {text}
        {link && (
          <>
            {" "}
            <TextLink href={link} inline>
              {link}
            </TextLink>
          </>
        )}
      </InlineAlert>
    </div>
  );
}
