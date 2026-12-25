/** Specs of a house that isn't there. The first one is as long as a real one, with all that Markdown has. */

const NIGHTLY =
  "The nightly copy starts at 2:00 AM and is kept for 7 days. After that, the oldest one makes room for the newest.";

const BACKUPS = `# Backups

Every photo, document and setting in the house exists three times: on the machine that uses it, on the basement server, and in the cloud. This spec says what gets copied, how often, and how you know that it worked.

## What gets copied

| What | From | How often |
| --- | --- | --- |
| **Photos** | Both phones | As they're taken |
| **Documents** | The two laptops | Every hour |
| **Settings** | The server and the router | Every night |

- **Movies and music aren't copied.** They can be bought or downloaded again.
- **A new laptop isn't copied by itself.** Somebody adds it once.

## Where the copies are

1. The first copy is on the basement server, on two disks that hold the same.
2. The second is in the cloud, locked with a key that only the house has.

The key is printed on paper, in the folder with the passports.

## How long copies are kept

${NIGHTLY}

A copy that was made by hand stays until somebody deletes it. It has a name that says why it was made, such as \`before-the-new-router\`.

## Getting something back

Anyone in the house can bring back their own files, without help. A file from yesterday is back in under a minute, and the whole photo library within a day.

## When something goes wrong

- **One night without a copy** is only written down.
- **Two nights in a row** send a message, as [Who gets alerts](alerts.md#who-hears-first) says.
- **A disk that reports errors** sends one right away.

## Space

The server holds 8 TB, and warns when 80% is used.
`;

const ALERTS = `# Who gets alerts

Something in the house can break at any hour. This spec says who hears about it, how, and when it can wait.

## What counts as an alert

Only what somebody has to do something about. The rest is written down.

## Who hears first

Whoever is on duty that week, on the phone.

## At night

Between 10 PM and 7 AM, only water, smoke and an open door make a sound. Everything else waits until 7.

## When nobody answers

After 15 minutes, the other one hears about it too. After an hour, the alert repeats once and then stays quiet.

It never calls the neighbors by itself. Their number is on the note next to the fuse box, under \`help\`.

## The server

It sends an alert when a nightly copy failed twice, and when 80% of its space is used. [Backups](backups.md) says more.
`;

const WIFI = `# Wi-Fi for guests

Guests get a network of their own, and see nothing else in the house.

## The password

It's on the fridge, and changes on the first of each month.
`;

const WATERING = `# Watering the garden

Every evening at 8, unless it rained that day.

## In a dry week

The tomatoes get twice as much. Nothing else does.
`;

const BREAD = `# The weekend bread

It starts on Friday night, and is in the oven on Saturday at 8.

## The dough

It rests in the fridge over night. The nightly rest is what makes it good.
`;

const BEDS = `# Beds

Which bed has what in it, and what comes after that.

## What goes where

Tomatoes stay in the bed at the wall, because it's the warmest.
`;

const POND = `# The pond

It has fish, so nothing goes into the water that they don't like.
`;

const FOLDER = "docs/specs";

interface Pushed {
  repo: string;
  /** What the owner has seen, or not yet. */
  isNews?: boolean;
  by: string;
  hoursAgo: number;
  files: Record<string, string>;
}

/** The oldest first, as each repo got them. */
export const SPEC_PUSHES: readonly Pushed[] = [
  {
    ...{ repo: "example/recipes", by: "robin-example", hoursAgo: 900 },
    files: { [`${FOLDER}/weekend-bread.md`]: BREAD },
  },
  {
    ...{ repo: "example/basement", by: "robin-example", hoursAgo: 700 },
    files: {
      [`${FOLDER}/backups.md`]: BACKUPS,
      [`${FOLDER}/network/guests.md`]: WIFI,
    },
  },
  {
    ...{ repo: "example/basement", by: "robin-example", hoursAgo: 74 },
    files: { [`${FOLDER}/alerts.md`]: ALERTS },
  },
  // A repo that was switched on after the others, so all of it still waits.
  {
    ...{ repo: "example/garden", by: "robin-example", hoursAgo: 300 },
    isNews: true,
    files: { [`${FOLDER}/beds.md`]: BEDS, [`${FOLDER}/pond.md`]: POND },
  },
  {
    ...{ repo: "example/basement", by: "kit-example", hoursAgo: 5 },
    isNews: true,
    files: { [`${FOLDER}/watering.md`]: WATERING },
  },
  {
    ...{ repo: "example/basement", by: "kit-example", hoursAgo: 2 },
    isNews: true,
    files: {
      [`${FOLDER}/backups.md`]: BACKUPS.replace(
        NIGHTLY,
        `${NIGHTLY.replace("7 days", "30 days")}\n\nThe first copy of each month is kept for a year.`,
      ),
    },
  },
];
