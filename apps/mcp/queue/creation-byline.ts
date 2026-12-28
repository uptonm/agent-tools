export function creationByline(name: string, run?: { task: string }) {
  const display = name
    .replace(/[^\p{L}\p{N} ._-]/gu, " ")
    .trim()
    .slice(0, 100);
  const role = run ? `queue worker for ${run.task}` : "on behalf of the owner";
  return `Created through Agent Tools by ${display || "an agent"} (${role}).`;
}
