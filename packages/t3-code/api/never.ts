import type { ApiRoute } from "@agent-tools/internal/api";

const needsThread = "Needs a calling thread in T3 Code.";
const needsFullAccess = "Needs Full access in T3 Code.";

const reasons = new Map([
  [
    "watch_pull_request",
    "Can wake a worker with feedback that was never shown for approval.",
  ],
  ["t3_thread_send_attachments", "Needs T3 Code's attachment upload."],
  ["t3_attachment_discard", "Needs T3 Code's attachment upload."],
  ["pull_request_read", needsThread],
  ["pull_request_list", needsThread],
  ["pull_request_create", needsThread],
  ["pull_request_update", needsThread],
  ["pull_request_respond", needsThread],
  ["pull_request_review", needsThread],
  ["pull_request_merge", needsThread],
  ["ci_logs", needsThread],
  ["ci_rerun", needsThread],
  ["t3_project_create", needsFullAccess],
  ["t3_project_update", needsFullAccess],
  ["t3_project_delete", needsFullAccess],
  ["t3_project_clone", needsFullAccess],
  ["t3_theme_set", needsFullAccess],
  ["t3_environment_unlink", needsFullAccess],
  ["request_secret", "Asks for a password or key that an agent could read."],
  [
    "t3_environment_link",
    "Pairs another machine and extends what the connection can reach.",
  ],
  ["t3_thread_handoff", "Can pair another machine while moving a thread."],
  [
    "t3_mcp_server_update",
    "Changes which tools and credentials workers can use.",
  ],
  [
    "t3_environment_preferences_update",
    "Changes the machine's defaults for workers.",
  ],
  [
    "t3_attachment_prepare_upload",
    "Issues a signed credential for uploading outside Agent Tools.",
  ],
  [
    "run_scheduled_task_now",
    "Starts saved work without naming the worker and its access in the request.",
  ],
  [
    "write_pull_request_guides",
    "Starts background workers with settings selected by T3 Code.",
  ],
]);

export const excluded = (name: string) => reasons.get(name);

export const never = ({ path }: ApiRoute): string | undefined =>
  excluded(path.slice("/mcp/".length));

export const secretRequest = "request_secret";
