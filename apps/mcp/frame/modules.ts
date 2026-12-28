/** One part of Agent Tools, with its own page. */
export interface Module {
  label: string;
  path: string;
  /** The name of one of the kit's icons. */
  icon: string;
}

const approvals: Module = {
  label: "Approvals",
  path: "/approvals",
  icon: "inbox",
};
const activity: Module = {
  label: "Activity",
  path: "/activity",
  icon: "activity",
};
const usage: Module = { label: "Usage", path: "/usage", icon: "clock" };
const connectors: Module = {
  label: "Connectors",
  path: "/connectors",
  icon: "grid",
};
export const AGENTS: Module = { label: "Agents", path: "/agents", icon: "bot" };
/** Its page is the queue: what runs, what waits in line, and what waits for the owner. */
export const TASKS: Module = {
  label: "Tasks",
  path: "/tasks",
  icon: "checklist",
};
const specs: Module = { label: "Specs", path: "/specs", icon: "file" };
const rules: Module = {
  label: "Rules and skills",
  path: "/rules",
  icon: "compass",
};
const homeConnection: Module = {
  label: "Home Connection",
  path: "/home-connection",
  icon: "home",
};
const machines: Module = {
  label: "Machines",
  path: "/machines",
  icon: "laptop",
};

/** Set once for each device, so it's next to the account and not in the navigation. */
export const NOTIFICATIONS: Module = {
  label: "Notifications",
  path: "/notifications",
  icon: "bell",
};

/** Add a new module here. The sidebar shows it, and phones use the same groups. */
export const SECTIONS: readonly {
  title?: string;
  modules: readonly Module[];
}[] = [
  { modules: [approvals, activity, usage] },
  { title: "Workspace", modules: [TASKS, specs, rules, connectors, AGENTS] },
  { title: "Infrastructure", modules: [homeConnection, machines] },
];

export const MODULES: readonly Module[] = SECTIONS.flatMap(
  ({ modules }) => modules,
);

/** The module whose waiting requests the navigation counts. */
export const COUNTED = approvals;
