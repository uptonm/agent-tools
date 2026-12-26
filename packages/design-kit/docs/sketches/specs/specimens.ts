import { SPEC_PUSHES } from "../../../../../scripts/pull-request/sample/specs";

export type Mark = "changed" | "new" | "deleted";

export interface Spec {
  path: string;
  repo: string;
  title: string;
  text: string;
  previous?: string;
  hoursAgo: number;
  mark?: Mark;
  author: string;
  gone?: boolean;
}

const files = new Map<string, Spec>();
for (const { repo, by, hoursAgo, files: push, isNews } of SPEC_PUSHES) {
  for (const [path, body] of Object.entries(push)) {
    const key = `${repo}/${path}`;
    const previous = files.get(key)?.text;
    const code =
      "backup verify --source basement --include photos,documents,settings --report-format summary --notify-on-error";
    const text = path.endsWith("/backups.md")
      ? `${body}\n## Check the latest copy\n\n\`\`\`sh\n${code}\n\`\`\`\n`
      : body;
    files.set(key, {
      path,
      repo,
      title: body.split("\n")[0]?.slice(2) ?? "Spec",
      text,
      previous,
      hoursAgo,
      mark: isNews ? (previous ? "changed" : "new") : undefined,
      author: by,
    });
  }
}

export const keyOf = ({ repo, path }: Spec) => `${repo}/${path}`;

const wifi = files.get("example/basement/docs/specs/network/guests.md");
if (wifi) {
  wifi.mark = "deleted";
  wifi.hoursAgo = 24;
}
const bread = files.get("example/recipes/docs/specs/weekend-bread.md");
if (bread) bread.gone = true;

const library = {
  basement: [
    [
      "service-restarts",
      "Restarting a service",
      "Restart one service at a time. Check its status again before moving to the next one.",
    ],
    [
      "photos",
      "Where the photo library lives",
      "The library lives on the basement server. The phones keep smaller copies for everyday use.",
    ],
    [
      "updates",
      "The server update window",
      "Install routine updates on Saturday morning, after the overnight copy finishes.",
    ],
    [
      "family-access",
      "Family access to shared files",
      "Every household member can read the shared folders. Only their owners can change personal folders.",
    ],
    [
      "power-outage",
      "When the power goes out",
      "The battery keeps the router and server running long enough to shut down safely.",
    ],
  ],
  garden: [
    [
      "seed-starting",
      "Starting seeds indoors",
      "Start tomatoes indoors six weeks before the last frost. Label each tray with the sowing date.",
    ],
    [
      "compost",
      "What goes in the compost",
      "Use plant scraps and dry leaves. Keep the pile damp and turn it when the middle cools.",
    ],
    [
      "tools",
      "Where garden tools go",
      "Clean hand tools before hanging them in the shed. Store batteries in the house.",
    ],
    [
      "rain-barrel",
      "Running the rain barrel",
      "Use the barrel for the beds closest to the shed. Drain it before the first freeze.",
    ],
    [
      "winter",
      "Getting the beds ready for winter",
      "Remove the stakes and cover bare soil with leaves once the last crop comes out.",
    ],
  ],
  workshop: [
    [
      "bookings",
      "Booking the shared workshop",
      "Reserve the room on the shared calendar and leave time to clean up before the next booking.",
    ],
    [
      "materials",
      "Shared materials and offcuts",
      "Label reusable offcuts by material. Keep project stock on the named shelves.",
    ],
    [
      "stock",
      "Replacing shared supplies",
      "Write down what ran out so the next restock can cover it.",
    ],
    [
      "projects",
      "Storing work in progress",
      "Use a tray with a name and collection date. Keep the main bench clear overnight.",
    ],
    [
      "cleanup",
      "Closing the workshop",
      "Clean the benches, return shared tools, and check that the windows are shut.",
    ],
    [
      "orientation",
      "Giving a workshop tour",
      "Show new members where materials, cleanup supplies, and the first-aid kit are kept.",
    ],
  ],
} as const;

for (const [name, entries] of Object.entries(library)) {
  const repo = `example/${name}`;
  for (const [index, [slug, title, body]] of entries.entries()) {
    const path = `docs/specs/${slug}.md`;
    files.set(`${repo}/${path}`, {
      path,
      repo,
      title,
      text: `# ${title}\n\n${body}`,
      hoursAgo: 48 + index * 39,
      author: "robin-example",
    });
  }
}

export const specs = [...files.values()].sort(
  (a, b) => a.hoursAgo - b.hoursAgo,
);

export const ageOf = ({ hoursAgo }: Spec) =>
  hoursAgo < 24 ? `${hoursAgo}h ago` : `${Math.floor(hoursAgo / 24)}d ago`;
