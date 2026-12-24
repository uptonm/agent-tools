import type { SetupStep } from "@agent-tools/internal";
import { CopyButton } from "./copy-button";

/** How to make a service's app, and which of it can be handed to somebody else. */
export function SetupSteps({ steps }: { steps: readonly SetupStep[] }) {
  return (
    <ol>
      {steps.map(({ text, link, copy, hasSecret }) => (
        <li key={text}>
          {text}
          {link && (
            <>
              {" "}
              <a href={link} target="_blank" rel="noreferrer">
                Open {new URL(link).host} ↗
              </a>
            </>
          )}
          {copy && (
            <>
              {" "}
              <CopyButton text={copy} />
            </>
          )}{" "}
          <small>
            {hasSecret ? "Secret: do this yourself." : "No secret."}
          </small>
        </li>
      ))}
    </ol>
  );
}
