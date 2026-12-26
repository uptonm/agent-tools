import { expect, test } from "bun:test";
import { hideApiAnswer, hideApiText } from "@agent-tools/api-tools/answer";

const redactions = { marks: new Set<string>(), values: [] };

test("the filter keeps a page token and hides secrets by name, address and shape", () => {
  expect(
    hideApiAnswer(
      {
        nextPageToken: "page-2",
        accesstoken: "hide-me",
        password2: "hide-me",
        key: "plain",
        value: "plain",
      },
      redactions,
    ),
  ).toEqual({
    nextPageToken: "page-2",
    accesstoken: "[hidden]",
    password2: "[hidden]",
    key: "plain",
    value: "plain",
  });
  const text = hideApiText(
    [
      "https://example.invalid/x?sig=abc&signature=def&X-Amz-Signature=ghi",
      "https://user:secret@example.invalid/x",
      "ftp://user:secret@files.invalid/x",
      "https://discord.com/api/webhooks/123/abc-def",
      "lin_api_abcdefghijklmnopqrstuvwxyz",
      "ya29.a0AfH6SMBexample",
      "AIzaSyA-exampleGoogleApiKey12",
    ].join(" "),
    redactions,
  );
  expect(text).not.toContain("abc");
  expect(text).not.toContain("secret");
  expect(text).not.toContain("abc-def");
  expect(text).not.toContain("lin_api_");
  expect(text).not.toContain("ya29.");
  expect(text).not.toContain("AIza");
});
