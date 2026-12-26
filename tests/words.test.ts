import { expect, test } from "bun:test";
import type { Service } from "@agent-tools/internal";
import { deedOf, titleOf } from "../apps/mcp/services/words";

test.each([
  ["cloudflare_delete_dns_record", "delete", "deleted", "DNS record"],
  ["linear_list_my_issues", "list", "listed", "my issues"],
  ["linear_create_issue", "create", "created", "issue"],
  ["google_gmail_list_threads", "list", "listed", "Gmail threads"],
  ["github_get_pr", "get", "read", "pull request"],
  ["unifi_get_client", "get", "read", "client"],
  // Only a verb, so it's about the service.
  ["spotify_search", "search", "searched", "Spotify"],
  ["sonos_pause", "pause", "paused", "Sonos"],
])("%s is told as what was done", (tool, verb, past, what) => {
  const [service] = tool.split("_") as [Service];
  expect(deedOf(service, tool)).toEqual({ verb, past, what });
});

test.each([
  ["cloudflare_delete_dns_record", "Delete DNS record"],
  ["google_gmail_delete_filter", "Delete Gmail filter"],
  ["google_calendar_list_calendars", "List calendars"],
  ["spotify_search", "Search Spotify"],
  // Its own.
  ["sonos_pause", "Pause"],
  ["google_gmail_reply", "Reply to a mail"],
])("%s has a title that starts with what it does", (tool, title) => {
  const [service] = tool.split("_") as [Service];
  expect(titleOf(service, tool)).toBe(title);
});

test("T3's usage read has the right words in Activity", () => {
  expect(deedOf("t3-code", "t3_usage_limits")).toEqual({
    verb: "read",
    past: "read",
    what: "cached usage limits",
  });
});
