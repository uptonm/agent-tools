import { Icon } from "@agent-tools/design-kit";

/*
 * What a new sign-in can count as, and what each of them gets. The page and
 * its action read these on the server, so they can't be in a file for the
 * browser: there, the server only gets a reference to them, and no values.
 */

/** What the owner can say a new sign-in is. The first one is what it is when they say nothing. */
export const WHOSE = ["unnamed", "owner"] as const;
export type Whose = (typeof WHOSE)[number];

interface Line {
  icon: string;
  title: string;
  detail?: string;
}

const ALWAYS: Line[] = [
  { icon: "clock", title: "Stay signed in", detail: "Until you revoke it" },
  { icon: "ban", title: "Can't see the keys of your connectors" },
];

/** What it gets, and what it never does. */
export const linesFor = (whose: Whose, hasUnnamed: boolean): Line[] =>
  whose === "owner"
    ? [
        {
          icon: "user",
          title: "This gives everything, as you",
          detail: "Also to an agent there that can read this sign-in",
        },
        {
          icon: "layers",
          title: "Use every tool you connected",
          detail: "Also to change things, without asking first",
        },
        ...ALWAYS,
      ]
    : [
        {
          icon: "bot",
          title: "It doesn't count as you",
          detail: "A call from there is Unnamed, an agent like the others",
        },
        hasUnnamed
          ? {
              icon: "layers",
              title: "May do what Unnamed may on that machine now",
              detail: "You change that on its page",
            }
          : {
              icon: "layers",
              title: "Starts with every tool off",
              detail: "You turn on what it may do, right after this",
            },
        ...ALWAYS,
      ];

/** The same list for the sign-in that Home Connection runs with. Nobody picks anything for that one. */
export const HOME_CONNECTION_GETS: Line[] = [
  {
    icon: "home",
    title: "Only for Home Connection",
    detail: "It can't use any tool, and it never counts as you",
  },
  ...ALWAYS,
];

export const Gets = ({ lines }: { lines: readonly Line[] }) => (
  <ul>
    {lines.map(({ icon, title, detail }) => (
      <li key={title} className={icon === "ban" ? "no" : undefined}>
        <Icon name={icon} />
        <div>
          <b>{title}</b>
          {detail && <span>{detail}</span>}
        </div>
      </li>
    ))}
  </ul>
);
