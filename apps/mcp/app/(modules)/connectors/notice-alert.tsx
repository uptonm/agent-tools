import { InlineAlert, TextLink } from "@agent-tools/design-kit";
import type { Notice } from "./notice";

/** What just happened, from the action that led here. */
export function NoticeAlert({ notice }: { notice: Notice }) {
  const { text, link, tone } = notice;
  const at = link ? text.indexOf(link) : -1;
  const isInText = link !== undefined && at !== -1;
  return (
    // A screen reader says it by itself. The kit's own role only does that for danger.
    <div role={tone === "danger" ? undefined : "status"}>
      <InlineAlert tone={tone}>
        {isInText ? text.slice(0, at) : text}
        {link && (
          <>
            {!isInText && " "}
            <TextLink href={link} inline>
              {link}
            </TextLink>
            {isInText && text.slice(at + link.length)}
          </>
        )}
      </InlineAlert>
    </div>
  );
}
