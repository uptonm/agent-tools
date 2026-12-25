import { Card, ListRow } from "@agent-tools/design-kit";

/** Every sketch by its name, with its address. */
export const PAGES = [
  {
    title: "The three directions, with work going on",
    pages: [
      {
        path: "/a",
        name: "A. The list, with a live strip on top",
        says: "One list over the whole width. A task's text opens in a panel at the side.",
      },
      {
        path: "/b",
        name: "B. The list and what happens now, side by side",
        says: "Both stay. A task's text opens right below its row.",
      },
      {
        path: "/c",
        name: "C. The list, one project at a time, epic by epic",
        says: "Each epic shows its tasks in the order they start, with the workers in it.",
      },
    ],
  },
  {
    title: "Direction B, moment by moment",
    pages: [
      {
        path: "/b/task",
        name: "A task, open",
        says: "Its text, and the press to delegate it.",
      },
      {
        path: "/b/menu",
        name: "Another model, this once",
        says: "The small menu beside the press.",
      },
      {
        path: "/b/before",
        name: "An epic, before its swarm",
        says: "What one press would start, and in which order.",
      },
      {
        path: "/b/running",
        name: "An epic, while its swarm runs",
        says: "Which work, which wait and for what, which are done.",
      },
      {
        path: "/b/automatic",
        name: "An epic on automatic",
        says: "What that means, where it's switched.",
      },
      {
        path: "/b/settings",
        name: "The settings",
        says: "Out of the way, behind one button.",
      },
      {
        path: "/b/empty",
        name: "Nothing yet",
        says: "Before Linear is connected.",
      },
      {
        path: "/phone",
        name: "On a phone",
        says: "The same, in one column. Look at it 390 wide.",
      },
      {
        path: "/phone/task",
        name: "On a phone, a task open",
        says: "Its text in a sheet, with the press.",
      },
    ],
  },
];

export const Start = () => (
  <div className="ls-page sk-start">
    <h1>Tasks, sketched</h1>
    <p className="ls-lead">
      Three ways to arrange the Tasks page, made of the design kit, with made-up
      data. Nothing here reaches a real service, and a press only changes this
      page.
    </p>
    {PAGES.map(({ title, pages }) => (
      <Card key={title} title={title} flush>
        {pages.map(({ path, name, says }) => (
          <ListRow key={path} href={path} title={name} subtitle={says} />
        ))}
      </Card>
    ))}
  </div>
);
