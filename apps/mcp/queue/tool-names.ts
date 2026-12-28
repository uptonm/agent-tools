export const GET_TASK = "tasks_get_task";
export const SEARCH_TASKS = "tasks_search";
export const CREATE_TASK = "tasks_create_task";
export const REPORT_TOOL = "tasks_report";
export const ADD_TASK_TOOL = "tasks_add_task";
export const RAISE_LABELS_TOOL = "tasks_raise_labels";
export const LIST_COMMENTS = "tasks_list_comments";
export const ADD_COMMENT = "tasks_add_comment";
export const EDIT_COMMENT = "tasks_edit_comment";
export const TASK_COMMENT_TOOLS = [LIST_COMMENTS, ADD_COMMENT, EDIT_COMMENT];
export const UPDATE_TASK = "tasks_update_task";
export const MOVE_TASK = "tasks_move_to_project";
export const LINK_BLOCKER = "tasks_link_blocker";
export const UNLINK_BLOCKER = "tasks_unlink_blocker";
export const UPDATE_PROJECT = "tasks_update_project";
export const TASK_EDITS = [
  UPDATE_TASK,
  MOVE_TASK,
  LINK_BLOCKER,
  UNLINK_BLOCKER,
  UPDATE_PROJECT,
];
export const WORKER_RUN_TOOLS = [
  UPDATE_TASK,
  REPORT_TOOL,
  CREATE_TASK,
  GET_TASK,
  ADD_TASK_TOOL,
  RAISE_LABELS_TOOL,
  ...TASK_COMMENT_TOOLS,
];
/** A skill of the owner's, in full. Its answer has only words that they accepted. */
export const GET_SKILL = "rules_get_skill";
/** The reads that a worker's text names with `--run`: of specs, and of skills. */
export const WORKER_SPEC_TOOLS = [
  "specs_get_spec",
  "specs_list_specs",
  GET_SKILL,
];
export const APPROVAL_RESULT_TOOL = "get_approval_result";

export const DISPATCH = "tasks_get_dispatch";
export const QUEUE_CONTROLS: readonly string[] = [
  DISPATCH,
  "queue_enqueue",
  "queue_dequeue",
  "queue_reorder",
  "queue_move_to_top",
  "queue_soft_kill",
  "queue_hard_kill",
  "queue_update_settings",
  "queue_get_settings",
  "tasks_build_now",
  "tasks_spike_now",
  "tasks_research_now",
  "tasks_pause_run",
  "tasks_resume_run",
  "tasks_steer_run",
];
