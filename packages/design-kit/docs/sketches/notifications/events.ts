export const reasons = {
  Question: {
    tone: "info",
    icon: "message",
    body: "Open Agent Tools to answer.",
  },
  Approval: {
    tone: "accent",
    icon: "inbox",
    body: "Open Agent Tools to review the request.",
  },
  Test: {
    tone: "success",
    icon: "check",
    body: "Open Agent Tools to see what to try.",
  },
  Access: {
    tone: "warning",
    icon: "lock",
    body: "Open Agent Tools to review the access needed.",
  },
} as const;

export const senders = {
  Akira: { provider: "Muse Code", mark: "muse.png" },
  Claude: { provider: "Claude Code", mark: "claudeAgent.svg" },
  Worker: { provider: "Codex", mark: "codex.png" },
} as const;

export type Reason = keyof typeof reasons;
export type Sender = keyof typeof senders;
type Entry = readonly [
  minute: string,
  reason: Reason,
  title: string,
  agent: Sender,
  status: "Delivered" | "Opened" | "Answered" | "Partial" | "Failed",
  ref: string,
];
const days: { date: string; entries: Entry[] }[] = [
  {
    date: "Dec 26",
    entries: [
      [
        "00:32",
        "Question",
        "Which builds still need the unsigned CLI?",
        "Worker",
        "Partial",
        "UPT-347",
      ],
    ],
  },
  {
    date: "Dec 25",
    entries: [
      [
        "23:46",
        "Approval",
        "Deploy the device sign-in fix",
        "Claude",
        "Partial",
        "UPT-265",
      ],
      [
        "22:54",
        "Test",
        "Open the security plan on your phone",
        "Akira",
        "Opened",
        "UPT-341",
      ],
      [
        "22:10",
        "Access",
        "Allow Cloudflare token creation",
        "Worker",
        "Delivered",
        "UPT-361",
      ],
      [
        "21:23",
        "Approval",
        "Start the weekly security plan",
        "Claude",
        "Opened",
        "UPT-341",
      ],
      [
        "20:29",
        "Question",
        "Which repositories go in the security plan?",
        "Worker",
        "Answered",
        "UPT-341",
      ],
      [
        "19:33",
        "Test",
        "Send a test from Notifications",
        "Akira",
        "Delivered",
        "UPT-358",
      ],
      [
        "18:26",
        "Approval",
        "Merge the signed release workflow",
        "Worker",
        "Opened",
        "UPT-344",
      ],
      [
        "17:18",
        "Access",
        "Connect the shared Google Drive folder",
        "Claude",
        "Delivered",
        "UPT-305",
      ],
      [
        "16:04",
        "Question",
        "Keep the last export or replace it?",
        "Worker",
        "Answered",
        "UPT-369",
      ],
      [
        "14:41",
        "Test",
        "Open a sign-in link on the spare laptop",
        "Worker",
        "Opened",
        "UPT-343",
      ],
      [
        "13:17",
        "Approval",
        "Enable the GitHub connector",
        "Claude",
        "Failed",
        "UPT-340",
      ],
      [
        "11:52",
        "Access",
        "Allow access to the team calendar",
        "Claude",
        "Opened",
        "UPT-356",
      ],
      [
        "10:46",
        "Question",
        "Who can approve the new deployment?",
        "Worker",
        "Answered",
        "UPT-352",
      ],
      [
        "09:13",
        "Test",
        "Try reconnecting the machine at home",
        "Worker",
        "Delivered",
        "UPT-350",
      ],
    ],
  },
  {
    date: "Dec 24",
    entries: [
      [
        "20:12",
        "Approval",
        "Deploy the new approval inbox",
        "Akira",
        "Opened",
        "UPT-357",
      ],
      [
        "18:36",
        "Question",
        "Should Spotify reconnect when its token expires?",
        "Worker",
        "Answered",
        "UPT-308",
      ],
      [
        "16:50",
        "Test",
        "Check the new sign-in on Safari",
        "Worker",
        "Opened",
        "UPT-343",
      ],
      [
        "15:13",
        "Access",
        "Let the Google connector read the team calendar",
        "Claude",
        "Delivered",
        "UPT-356",
      ],
      [
        "13:47",
        "Approval",
        "Start auditing connector permissions",
        "Claude",
        "Opened",
        "UPT-341",
      ],
      [
        "12:06",
        "Test",
        "Try replying to a service question",
        "Akira",
        "Opened",
        "UPT-357",
      ],
      [
        "10:38",
        "Approval",
        "Allow the Spotify connector to update playlists",
        "Claude",
        "Delivered",
        "UPT-308",
      ],
      [
        "08:54",
        "Test",
        "Check the Home Connection status",
        "Worker",
        "Delivered",
        "UPT-350",
      ],
    ],
  },
];

let lastSound = -Infinity;
export const events = [...days]
  .reverse()
  .flatMap(({ date, entries }) => {
    return entries
      .map(([minute, reason, title, agent, status, ref]) => ({
        id: `${date.slice(-2)}-${minute.replace(":", "")}`,
        date,
        minute,
        reason,
        title,
        agent,
        status,
        ref,
      }))
      .reverse()
      .map((event) => {
        const [hours = 0, minutes = 0] = event.minute.split(":").map(Number);
        const at = Number(date.slice(-2)) * 1440 + hours * 60 + minutes;
        const sounded = event.status !== "Failed" && at - lastSound >= 240;
        if (sounded) lastSound = at;
        if (event.status === "Opened" || event.status === "Answered")
          lastSound = -Infinity;
        return { ...event, sounded };
      });
  })
  .reverse();

export type Event = (typeof events)[number];
