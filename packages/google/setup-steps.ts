import type { AppAddresses, SetupStep } from "@agent-tools/internal";

const CONSOLE = "https://console.cloud.google.com";

const enable = (name: string, api: string): SetupStep => ({
  text: `Turn on the ${name} API: select Enable.`,
  link: `${CONSOLE}/apis/library/${api}.googleapis.com`,
  hasSecret: false,
});

/** How the owner makes the OAuth client. docs/setup.md says why. */
export const setupSteps = ({
  connected,
}: AppAddresses): readonly SetupStep[] => [
  {
    text: "Create a new Google Cloud project named agent-tools. It's free and needs no billing account. Don't use home's project: disconnecting here would sign home out too. In each step after this, check that the new project is the one selected at the top of the page.",
    link: `${CONSOLE}/projectcreate`,
    hasSecret: false,
  },
  enable("Gmail", "gmail"),
  enable("Google Calendar", "calendar-json"),
  enable("Google Drive", "drive"),
  {
    text: "Select Get started. Enter agent-tools as the app name, and your own address as the support and the contact address. Pick External as the audience. At the end, Google asks you to agree to its User Data Policy, so do this step yourself.",
    link: `${CONSOLE}/auth/overview`,
    hasSecret: false,
  },
  {
    text: "Select Publish app, then Confirm. The status must say In production: while it says Testing, Google ends every sign-in after 7 days. Don't start Google's verification.",
    link: `${CONSOLE}/auth/audience`,
    hasSecret: false,
  },
  {
    text: "Select Create client. Pick Web application as the type, and enter agent-tools as the name. Add the address below under Authorized redirect URIs, then select Create. Google shows the client secret once, so keep the page open.",
    link: `${CONSOLE}/auth/clients`,
    copy: connected,
    hasSecret: true,
  },
  {
    text: "Copy the client ID and client secret, and enter both here.",
    hasSecret: true,
  },
];
