export const REPORT_TOOL = "tasks_report";
export const ADD_TASK_TOOL = "tasks_add_task";
export const RAISE_LABELS_TOOL = "tasks_raise_labels";
export const LIST_COMMENTS = "tasks_list_comments";
export const ADD_COMMENT = "tasks_add_comment";
export const EDIT_COMMENT = "tasks_edit_comment";
export const TASK_COMMENT_TOOLS = [LIST_COMMENTS, ADD_COMMENT, EDIT_COMMENT];
export const WORKER_RUN_TOOLS = [
  REPORT_TOOL,
  ADD_TASK_TOOL,
  RAISE_LABELS_TOOL,
  ...TASK_COMMENT_TOOLS,
];
export const WORKER_SPEC_TOOLS = ["specs_get_spec", "specs_list_specs"];
export const APPROVAL_RESULT_TOOL = "get_approval_result";
