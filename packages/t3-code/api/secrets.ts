// Additional sensitive fields whose names alone do not identify them as secrets.
export const leavesOut = {
  t3_attachment_prepare_upload: ["relativeUrl", "uploadUrl"],
  schedule_task: ["webhookUrl"],
  t3_workflow: ["hooks"],
  t3_mcp_server_update: ["args", "env", "headers", "oauth"],
  t3_mcp_servers_read: ["args", "env", "headers", "oauth"],
} as const;

export const secretInputs = {
  t3_mcp_server_update: ["server"],
} as const;

export const privateInputs = {
  comment_on_issue: ["body"],
  create_issue: ["body"],
  pull_request_create: ["body"],
  pull_request_respond: ["body"],
  pull_request_review: ["body", "comments"],
  pull_request_update: ["body"],
  schedule_task: ["prompt"],
  t3_environment_preferences_update: ["sourceControlWritingStyle"],
  t3_pending_request: ["answers"],
  t3_queue: ["text"],
  t3_thread_handoff: ["continuationPrompt"],
  t3_thread_launch: ["message", "attachments"],
  t3_thread_send: ["message"],
  t3_thread_send_attachments: ["message", "attachments"],
  t3_workflow: ["input", "value"],
} as const;
