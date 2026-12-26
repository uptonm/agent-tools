import { expect, mock, test } from "bun:test";
import * as reactDom from "react-dom";
import { renderToStaticMarkup } from "react-dom/server";

let pending = false;
mock.module("react-dom", () => ({
  ...reactDom,
  useFormStatus: () => ({ pending }),
}));

const { SubmitButton } = await import("../apps/mcp/design/submit-button");

test("pending task actions stay visible, disabled and the same size", () => {
  const actions = () =>
    renderToStaticMarkup(
      <>
        <SubmitButton keepSize working="Opening">
          Look at 2 tasks and start
        </SubmitButton>
        <SubmitButton
          keepSize
          working="Stopping"
          aria-label="Stop task for UPT-35"
        >
          Stop task
        </SubmitButton>
      </>,
    );
  expect(actions()).not.toContain('disabled=""');
  pending = true;
  const busy = actions();
  expect(busy.match(/disabled=""/g)).toHaveLength(2);
  expect(busy).toContain(">Look at 2 tasks and start</button>");
  expect(busy).toContain(">Stop task</button>");
  expect(busy).toContain('aria-label="Stop task for UPT-35"');
  expect(busy).not.toMatch(/Opening|Stopping|<svg/);
  expect(
    renderToStaticMarkup(<SubmitButton working="Saving">Save</SubmitButton>),
  ).toContain("Saving");
});
