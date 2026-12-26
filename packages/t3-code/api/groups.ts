// Groups track what the owner would trust an agent to do. Their IDs are saved in permissions.
// Each entry records the reviewed effect and, for a change, its warning.
export const reviewed = {
  "thread-history": {
    title: "Thread history",
    calls: {
      t3_thread_list: ["read"],
      t3_thread_read: ["read"],
      t3_thread_search: ["read"],
      t3_thread_wait: ["read"],
    },
  },
  "worker-messages": {
    title: "Start and message workers",
    calls: {
      t3_queue: ["destructive", "Changes queued work"],
      t3_thread_launch: ["destructive", "Uses your subscription"],
      t3_thread_send: ["destructive", "Uses your subscription"],
      t3_thread_send_attachments: ["destructive", "Uses your subscription"],
    },
  },
  "worker-stops": {
    title: "Stop workers",
    calls: {
      t3_thread_force_stop: ["destructive", "Stops work"],
      t3_thread_interrupt: ["destructive", "Stops work"],
    },
  },
  "thread-answers": {
    title: "Answer a worker",
    calls: {
      t3_pending_request: ["destructive", "Answers for you"],
    },
  },
  "thread-settings": {
    title: "Organize threads",
    calls: {
      t3_thread_configure: ["destructive", "Changes worker settings"],
      t3_thread_organize: ["destructive", "Can archive threads"],
      t3_thread_update: ["destructive", "Renames threads"],
    },
  },
  "thread-moves": {
    title: "Move threads and their contents",
    calls: {
      t3_thread_handoff: ["write", "Asks to move work"],
      t3_thread_transfer: ["destructive", "Copies thread contents"],
    },
  },
  attachments: {
    title: "Prepare attachments",
    calls: {
      t3_attachment_discard: ["destructive", "Deletes"],
      t3_attachment_prepare_upload: ["destructive", "Makes a key"],
    },
  },
  projects: {
    title: "Projects and worktrees",
    calls: {
      t3_project_list: ["read"],
      t3_project_read: ["read"],
      t3_worktree_list: ["read"],
    },
  },
  "project-settings": {
    title: "Change projects",
    calls: {
      t3_project_clone: ["destructive", "Writes on your machine"],
      t3_project_create: ["destructive", "Writes on your machine"],
      t3_project_delete: ["destructive", "Deletes"],
      t3_project_update: ["destructive", "Changes where agents work"],
    },
  },
  "pull-requests": {
    title: "Pull requests and checks",
    calls: {
      ci_logs: ["read"],
      pull_request_list: ["read"],
      pull_request_read: ["read"],
      read_pull_request_guide: ["read"],
    },
  },
  "pull-request-changes": {
    title: "Publish and review pull requests",
    calls: {
      pull_request_create: ["write", "Publishes a pull request"],
      pull_request_respond: ["destructive", "Sends to other people"],
      pull_request_review: ["write", "Sends to other people"],
      pull_request_update: ["destructive", "Changes pull request state"],
      write_pull_request_guides: ["destructive", "Uses your subscription"],
    },
  },
  "pull-request-merges": {
    title: "Merge pull requests",
    calls: {
      pull_request_merge: ["destructive", "May go live"],
    },
  },
  "check-reruns": {
    title: "Rerun checks",
    calls: {
      ci_rerun: ["destructive", "May go live"],
    },
  },
  "pull-request-watches": {
    title: "Pull requests linked to threads",
    calls: {
      link_pull_request: ["write", "Links a pull request"],
      link_pull_requests: ["write", "Links pull requests"],
      list_thread_pull_requests: ["read"],
      unlink_pull_request: ["destructive", "Removes links and watches"],
      unlink_pull_requests: ["destructive", "Removes links and watches"],
      unwatch_pull_request: ["destructive", "Stops watching a PR"],
      watch_pull_request: ["write", "Watches a pull request"],
    },
  },
  issues: {
    title: "Issues and thread links",
    calls: {
      comment_on_issue: ["write", "Sends to other people"],
      create_issue: ["write", "Visible to other people"],
      link_issue: ["write", "Links an issue"],
      list_issues: ["read"],
      list_thread_issues: ["read"],
      read_issue: ["read"],
      set_issue_state: ["destructive", "Changes issue state"],
      unlink_issue: ["destructive", "Removes an issue link"],
    },
  },
  schedules: {
    title: "Scheduled work",
    calls: {
      delete_scheduled_task: ["destructive", "Deletes"],
      list_scheduled_tasks: ["read"],
      run_scheduled_task_now: ["destructive", "Uses your subscription"],
      schedule_task: ["destructive", "Pauses scheduled work"],
    },
  },
  workflows: {
    title: "Workflows",
    calls: {
      t3_workflow: ["destructive", "Can stop workflows"],
      t3_workflow_stop: ["destructive", "Stops work"],
    },
  },
  "machine-settings": {
    title: "Machine and model settings",
    calls: {
      orchestrator_capabilities: ["read"],
      t3_environment_preferences_update: [
        "destructive",
        "Changes worker defaults",
      ],
      t3_environment_read: ["read"],
    },
  },
  "machine-links": {
    title: "Linked machines",
    calls: {
      t3_environment_link: ["write", "Changes who gets in"],
      t3_environment_links: ["read"],
      t3_environment_unlink: ["destructive", "Changes who gets in"],
    },
  },
  "mcp-servers": {
    title: "MCP servers on the machine",
    calls: {
      t3_mcp_server_update: ["destructive", "Changes tools workers get"],
      t3_mcp_servers_read: ["read"],
    },
  },
  appearance: {
    title: "Appearance",
    calls: {
      t3_theme_read: ["read"],
      t3_theme_set: ["destructive", "Changes how it looks"],
    },
  },
} as const;
