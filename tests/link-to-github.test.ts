import { expect, test } from "bun:test";
import { linkToGitHub } from "../apps/mcp/decisions/ending";

// What the page may link to when an answer ended somewhere else.

test("a link to GitHub stays as it is", () => {
  for (const link of [
    "https://github.com/octo/basement/pull/7",
    "https://github.com/octo/basement/pull/7/files?w=1#diff-1",
    "https://github.com/",
  ]) {
    expect(linkToGitHub(link)).toBe(link);
  }
});

test("a link that can be read in two ways is written in one", () => {
  for (const link of [
    "HTTPS://GitHub.com/octo/basement/pull/7",
    "https:\\\\github.com\\octo\\basement\\pull\\7",
    " https://git\thub.com/octo/basement/pull/7\n",
    "https://github.com:443/octo/basement/pull/7",
    "https://@github.com/octo/basement/pull/7",
  ]) {
    expect(linkToGitHub(link)).toBe("https://github.com/octo/basement/pull/7");
  }
});

test("a link to anywhere else is none", () => {
  for (const link of [
    undefined,
    "",
    "github.com/octo",
    "/octo/basement",
    "//github.com/octo",
    "http://github.com/octo",
    "javascript:alert(1)//github.com",
    "data:text/html,github.com",
    "ftp://github.com/octo",
    "https://github.com.example/octo",
    "https://github.com./octo",
    "https://notgithub.com/octo",
    "https://gist.github.com/octo",
    "https://www.github.com/octo",
    "https://github.com:8443/octo",
    "https://octo@github.com/octo",
    "https://octo:pass@github.com/octo",
    "https://:pass@github.com/octo",
    "https://github.com@example.com/octo",
    "https://example.com/https://github.com/octo",
    "https://example.com#https://github.com",
    // With a letter from another alphabet that looks the same.
    "https://g\u0456thub.com/octo",
  ]) {
    expect(linkToGitHub(link)).toBeUndefined();
  }
});
