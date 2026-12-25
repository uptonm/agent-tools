import { Card, ListRow } from "@agent-tools/design-kit";

/** Every sketch by its name, with its address. */
export const PAGES = [
  {
    title: "The three directions, with work going on",
    pages: [
      {
        path: "/a",
        name: "A. The river",
        says: "One column, top to bottom, by where work is in its life.",
      },
      {
        path: "/b",
        name: "B. The tree and what happens now, side by side",
        says: "Projects, epics and tasks, one line each.",
      },
      {
        path: "/c",
        name: "C. Three cards: your move, in motion, everything",
        says: "Sorted by who has the ball.",
      },
    ],
  },
  {
    title: "Direction B, moment by moment",
    pages: [
      {
        path: "/b/task",
        name: "A task, open",
        says: "Its text, and what the press on it means.",
      },
      {
        path: "/b/menu",
        name: "Another model, this once",
        says: "The small menu beside the press.",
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
