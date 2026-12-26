export function taskAddress(id: string, list = "/tasks") {
  const here = list.includes("#")
    ? list
    : `${list}#task-${encodeURIComponent(id)}`;
  return `/tasks/${encodeURIComponent(id)}?${new URLSearchParams({ list: here })}`;
}

export function listAddress(value: string | string[] | undefined) {
  if (typeof value !== "string" || !value.startsWith("/tasks")) return "/tasks";
  const address = new URL(value, "https://tasks.invalid");
  return address.pathname === "/tasks"
    ? `/tasks${address.search}${address.hash}`
    : "/tasks";
}
