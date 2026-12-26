type Choice = { label: string; effect: string; answer: string };

export type Receipt = "Answered" | "Approved" | "Declined";
export type AnsweredBy = "Mike" | "Akira for Mike";

export type Request = {
  id: string;
  title: string;
  kind: "Review" | "Tool call" | "Question" | "Plan" | "Update";
  from: string;
  address: string;
  asked: string;
  why: string;
  effect: string;
  risk: string;
  recommendation?: string;
  update?: string;
  previousAnswer?: { answer: string; answeredBy: AnsweredBy; receipt: Receipt };
  choices?: readonly [Choice, Choice];
  task?: {
    id: string;
    title: string;
    scope: string;
    checks?: readonly string[];
  };
  original?: string;
  tool?: { name: string; via: string; input: string };
  timeLeft?: string;
  state?: "Running" | "Check result";
};

export const requests: readonly Request[] = [
  {
    id: "review-address",
    title: "Hide the device name in connection errors?",
    kind: "Review",
    from: "Security worker",
    address: "security@workers.example",
    asked: "12 min ago",
    why: "Two reviewers disagree on what agents should see when a home device can’t connect.",
    effect:
      "The worker changes the error and sends the pull request back to review.",
    risk: "The wording can change again. A name already shown can’t be taken back.",
    recommendation:
      "Hide the full address. The name can reveal the device’s location.",
    choices: [
      {
        label: "Hide device name",
        effect: "Future errors show only “Connection failed.”",
        answer:
          "Remove the entire address, including the device name, from agent-facing connection errors.",
      },
      {
        label: "Keep device name",
        effect: "Future errors can show the device name.",
        answer:
          "Keep the device name in the error. Remove the rest of the address.",
      },
    ],
    task: {
      id: "UPT-368",
      title: "Leave a home device’s address out of an error",
      scope:
        "Remove local addresses from agent-facing home connection errors and keep enough information for the owner to troubleshoot.",
      checks: [
        "Check both hostnames and numeric addresses when the device is unreachable.",
        "Keep the owner’s diagnostic detail in the connection settings.",
        "Run the error-text tests before sending the pull request back to review.",
      ],
    },
    original:
      "When a home device connection fails, should the agent-facing error hide the full address, or may it keep the device name for troubleshooting?",
  },
  {
    id: "checks-passed",
    title: "Connection error checks passed",
    kind: "Update",
    from: "Security worker",
    address: "security@workers.example",
    asked: "9 min ago",
    why: "The worker ran the new tests against the proposed error text.",
    effect: "The test results are attached to the pull request for review.",
    risk: "This update records the result of the checks.",
    update:
      "The connection error tests passed. The pull request is ready for its next review.",
  },
  {
    id: "sign-check",
    title: "Send the release checklist to the two reviewers?",
    kind: "Tool call",
    from: "Release agent",
    address: "release@workers.example",
    asked: "7 min ago",
    timeLeft: "18 min left",
    why: "The reviewers need the checklist before they can verify the release.",
    effect: "Send one email to the two addresses shown in the inputs.",
    risk: "The message can be corrected by a follow-up. The original email can’t be recalled.",
    recommendation: "Send it so both reviewers can start.",
    choices: [
      {
        label: "Send the checklist",
        effect: "The two reviewers get the email once.",
        answer: "Approve this Gmail send once.",
      },
      {
        label: "Keep it unsent",
        effect: "No email goes out.",
        answer: "Deny this Gmail send.",
      },
    ],
    tool: {
      name: "google_gmail_send",
      via: "CLI",
      input:
        'to: "alex@review.example, sam@review.example"\nsubject: "Release checklist"\nbody: "Please verify the signed CLI build and confirm that the install instructions match the release artifact."',
    },
  },
  {
    id: "playlist",
    title: "Use the playlist name when its cover is missing?",
    kind: "Question",
    from: "Spotify worker",
    address: "spotify@workers.example",
    asked: "4 min ago",
    why: "Some playlists have no cover image. The worker needs a fallback for the list view.",
    effect: "Send your choice to the worker so it can finish the list layout.",
    risk: "A fallback can be changed in review. Long names may wrap.",
    recommendation: "Show the name so people can still identify the playlist.",
    choices: [
      {
        label: "Use the playlist name",
        effect: "The worker adds a text fallback.",
        answer: "Use the playlist name as the fallback.",
      },
      {
        label: "Use the default artwork",
        effect: "The worker uses the same artwork for missing covers.",
        answer: "Use the default artwork as the fallback.",
      },
    ],
    task: {
      id: "UPT-308",
      title: "Spotify: playlists, the queue and devices",
      scope: "Make playlists distinguishable in the connector.",
    },
    original: "What should stand in for a cover when Spotify returns no image?",
  },
  {
    id: "plan",
    title: "Start the Activity export plan?",
    kind: "Plan",
    from: "Queue planner",
    address: "planner@workers.example",
    asked: "2 min ago",
    why: "The two tasks are ready for a worker and have no open dependency.",
    effect: "Approve the two task texts as shown and queue them in order.",
    risk: "You can pause work that hasn’t started. Changes from running tasks still go through review.",
    recommendation: "Start both tasks after checking their text.",
    choices: [
      {
        label: "Queue both tasks",
        effect: "Workers can start them in order.",
        answer: "Approve the two task texts as shown and start the plan.",
      },
      {
        label: "Leave the plan waiting",
        effect: "Neither task starts from this request.",
        answer: "Leave the plan waiting.",
      },
    ],
    original:
      "1. Add a date range to the Activity export.\n2. Show when an export has reached its row limit.",
  },
  {
    id: "export",
    title: "Upload the Activity export to Drive",
    kind: "Tool call",
    from: "Activity agent",
    address: "activity@workers.example",
    asked: "20 min ago",
    why: "The owner asked for a copy of yesterday’s activity.",
    effect: "Upload one CSV to the owner’s Activity folder.",
    risk: "The owner can delete the uploaded file.",
    state: "Running",
  },
  {
    id: "move",
    title: "Move the release notes to the archive",
    kind: "Tool call",
    from: "Release agent",
    address: "release@workers.example",
    asked: "43 min ago",
    why: "The release is finished.",
    effect: "Move one file into the archive.",
    risk: "It can be moved back.",
    state: "Check result",
  },
  {
    id: "browser-log",
    title: "Keep browser diagnostics for 14 days?",
    kind: "Question",
    from: "Activity worker",
    address: "activity@workers.example",
    asked: "38 min ago",
    why: "A longer retention window helps compare reports across a release.",
    effect: "The worker updates the retention proposal and its tests.",
    risk: "Keeping logs longer uses more storage. The policy can change later.",
    choices: [
      {
        label: "Keep for 14 days",
        effect: "Reports can cover two weeks.",
        answer: "Use a 14-day retention period.",
      },
      {
        label: "Keep for 7 days",
        effect: "Retention stays at one week.",
        answer: "Keep the current seven-day period.",
      },
    ],
  },
  {
    id: "release-draft",
    title:
      "Create a private draft for the December release notes and attach the checklist?",
    kind: "Tool call",
    from: "Release agent",
    address: "release@workers.example",
    asked: "24 min ago",
    timeLeft: "32 min left",
    why: "The release reviewers want the changes collected in one draft.",
    effect: "Save one draft with the existing checklist attached.",
    risk: "The draft stays private and can be deleted.",
    choices: [
      {
        label: "Save the draft",
        effect: "One private draft is created.",
        answer: "Create the private release draft.",
      },
      {
        label: "Skip the draft",
        effect: "No draft is created.",
        answer: "Do not create a release draft.",
      },
    ],
    tool: {
      name: "google_gmail_create_draft",
      via: "CLI",
      input:
        'subject: "December release notes"\nattachment: "release-checklist.txt"',
    },
  },
  {
    id: "preview-build",
    title: "Build a preview of the settings page",
    kind: "Tool call",
    from: "Release agent",
    address: "release@workers.example",
    asked: "32 min ago",
    why: "The reviewer needs a preview to compare the settings layout.",
    effect: "Build a preview from the current branch.",
    risk: "The preview can be removed.",
    state: "Running",
  },
  {
    id: "pager",
    title: "Show the affected page in a failure alert",
    kind: "Review",
    from: "Activity worker",
    address: "activity@workers.example",
    asked: "3h ago",
    why: "Several alerts can have the same title.",
    effect: "Add the page name to the alert.",
    risk: "The wording can be revised.",
    previousAnswer: {
      receipt: "Approved",
      answeredBy: "Mike",
      answer: "Include the page name and keep the alert to one sentence.",
    },
  },
  {
    id: "checklist-link",
    title: "Put the latest checklist in the release notes",
    kind: "Review",
    from: "Release agent",
    address: "release@workers.example",
    asked: "4h ago",
    why: "The previous notes linked an older checklist.",
    effect: "Point reviewers to the current checklist.",
    risk: "The link can be updated again.",
    previousAnswer: {
      receipt: "Approved",
      answeredBy: "Akira for Mike",
      answer: "Link the December checklist from the draft release notes.",
    },
  },
  {
    id: "spec",
    title: "Accept the CLI install instructions",
    kind: "Review",
    from: "Docs worker",
    address: "docs@workers.example",
    asked: "1h ago",
    why: "The release command changed.",
    effect: "Accept the install instructions as shown in the spec.",
    risk: "A later revision can replace them.",
    previousAnswer: {
      receipt: "Approved",
      answeredBy: "Mike",
      answer:
        "Accept the install instructions as shown, including the new verification command.",
    },
    original:
      "Should the accepted CLI spec use the new signature verification command?",
  },
  {
    id: "invite",
    title: "Invite the release reviewers to the project",
    kind: "Tool call",
    from: "Release agent",
    address: "release@workers.example",
    asked: "2h ago",
    why: "The reviewers were due to review the release.",
    effect: "Invite two reviewers to the release project.",
    risk: "Invitees could see the project once they joined.",
    previousAnswer: {
      receipt: "Declined",
      answeredBy: "Akira for Mike",
      answer: "Keep the project private until the release is announced.",
    },
    original:
      "Should the release agent invite Alex and Sam to the project now?",
  },
];
