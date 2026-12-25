import { expect, test } from "bun:test";
import { linkToGitHub } from "../apps/mcp/decisions/ending";

// What the page may link to when an answer ended somewhere else.

const PULL = "/octo/basement/pull/7";
const COMMIT = `/octo/basement/commit/${"0a1b2c3d".repeat(5)}`;

test("a pull request and a commit stay as they are", () => {
  for (const path of [
    PULL,
    COMMIT,
    "/octo-org_x/a.b-c_d/pull/1234567",
    `/${"o".repeat(39)}/${"b".repeat(100)}/pull/7`,
  ]) {
    const link = `https://github.com${path}`;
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
    "https://github.com/octo/basement/commit/../pull/7",
  ]) {
    expect(linkToGitHub(link)).toBe(`https://github.com${PULL}`);
  }
});

test("a link to anywhere else than GitHub is none", () => {
  for (const start of [
    "",
    "//github.com",
    "github.com",
    "http://github.com",
    "ftp://github.com",
    "javascript:alert(1)//github.com",
    "data:text/html,github.com",
    "blob:https://github.com",
    "https://github.com.example",
    "https://github.com.",
    "https://githubxcom",
    "https://notgithub.com",
    "https://gist.github.com",
    "https://www.github.com",
    "https://github.com:8443",
    "https://octo@github.com",
    "https://octo:pass@github.com",
    "https://:pass@github.com",
    "https://github.com@example.com",
    "https://example.com/https://github.com",
    "https://example.com#https://github.com",
    // With a letter from another alphabet that looks the same.
    "https://g\u0456thub.com",
  ]) {
    expect(linkToGitHub(`${start}${PULL}`)).toBeUndefined();
  }
});

test("a link to anything else on GitHub is none", () => {
  for (const path of [
    "",
    "/",
    "/octo",
    "/octo/basement",
    "/octo/basement/pulls",
    "/octo/basement/pull/",
    "/octo/basement/pull/new",
    "/octo/basement/pull/12345678901",
    "/octo/basement/issues/7",
    "/octo/basement/commit/main",
    "/octo/basement/commit/0a1b2c3",
    "/octo/basement/archive/refs/heads/main.zip",
    "/octo/basement/releases/download/v1/setup.exe",
    "/login/oauth/authorize?client_id=1",
    "/logout",
    `${PULL}/`,
    `${PULL}/files`,
    `${PULL}?w=1`,
    `${PULL}?`,
    `${PULL}#`,
    `${PULL}#diff-1`,
    `${COMMIT}0`,
    `${COMMIT}.patch`,
    `/logout?to=${PULL}`,
    `/logout#${PULL}`,
    `/more${PULL}`,
    `/${PULL}`,
    "/octo/base%2fment/pull/7",
    "/octo//pull/7",
    "/octo/basement/pull/..",
    `/${"o".repeat(40)}/basement/pull/7`,
    `/octo/${"b".repeat(101)}/pull/7`,
  ]) {
    expect(linkToGitHub(`https://github.com${path}`)).toBeUndefined();
  }
});

test("what isn't text is none, and nothing breaks", () => {
  const link = `https://github.com${PULL}`;
  for (const what of [
    undefined,
    null,
    7,
    Symbol(link),
    [link],
    new URL(link),
    { toString: () => link },
  ]) {
    expect(linkToGitHub(what)).toBeUndefined();
  }
});
