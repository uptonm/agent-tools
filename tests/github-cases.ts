/** One good call of each of GitHub's tools that change something, and what the App needs for it. */
export const GITHUB_CHANGES: [string, object, string][] = [
  ["create_issue", { title: "A" }, "Issues"],
  ["update_issue", { issue: "12", title: "A" }, "Issues"],
  ["comment_on_issue", { issue: "12", body: "A" }, "Issues"],
  ["label_issue", { item: "12", add: "bug" }, "Issues"],
  ["assign_issue", { item: "12", add: "mona" }, "Issues"],
  ["create_pr", { title: "A", head: "feature/x" }, "Pull requests"],
  ["update_pr", { pr: "4", title: "A" }, "Pull requests"],
  ["comment_on_pr", { pr: "4", body: "A" }, "Issues"],
  ["review_pr", { pr: "4", body: "A" }, "Pull requests"],
  ["merge_pr", { pr: "4" }, "Contents"],
  ["create_branch", { branch: "a" }, "Contents"],
  [
    "write_file",
    { path: "a", content: "a", message: "A", branch: "feature/x" },
    "Contents",
  ],
  [
    "write_file_to_default_branch",
    { path: "a", content: "a", message: "A" },
    "Contents",
  ],
  ["create_release", { tag: "v3" }, "Contents"],
  ["delete_branch", { branch: "old" }, "Contents"],
  ["start_workflow", { workflow: "deploy.yml" }, "Actions"],
  ["rerun_workflow", { run: 900 }, "Actions"],
  ["cancel_workflow", { run: 902 }, "Actions"],
];
