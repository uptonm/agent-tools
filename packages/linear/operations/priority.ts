/** In Linear's order: its priorities are the numbers 0 to 4. */
export const PRIORITIES = ["none", "urgent", "high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const priorityNumber = (priority: Priority) =>
  PRIORITIES.indexOf(priority);
