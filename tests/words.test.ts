import { expect, test } from "bun:test";
import type { Service } from "@agent-tools/internal";
import { deedOf } from "../apps/mcp/services/words";

test.each([
  ["cloudflare_delete_dns_record", "delete", "deleted", "DNS record"],
  ["linear_list_my_issues", "list", "listed", "my issues"],
  ["linear_create_issue", "create", "created", "issue"],
  ["google_gmail_list_threads", "list", "listed", "Gmail threads"],
  ["github_get_pr", "get", "read", "pull request"],
  ["unifi_get_client", "get", "read", "client"],
])("%s is told as what was done", (tool, verb, past, what) => {
  const [service] = tool.split("_") as [Service];
  expect(deedOf(service, tool)).toEqual({ verb, past, what });
});
