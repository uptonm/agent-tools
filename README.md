# Pictures of the new design in the real app

One folder for each step, in the order the steps go live. Phone pictures are 390 px wide, desktop pictures 1280 px, both at 2x. They come from the real app with sample data, never from a real account.

The approved screens to compare with are in `screens/` on the `design-kit` branch.

- `1-base`: the frame, navigation, fonts, colors and logos (#53). What is inside the pages still has its old arrangement. Steps 2 to 4 replace it.
- `design-kit`: the page "not allowed", the first one that is made of the design kit's own components.
- `2-connectors`: made of the design kit. The list of what's connected, the page to add one, a page for each connector (new, connected, signed out, not working, locked, offline), Home Connection in every state and its Cloudflare plan. `connector-google-agents` shows who may use a connector, with a level for each part.
- `3-approvals-activity`: made of the design kit. The list of approvals, one request in every state (waiting, running, done, failed, denied, out of time, changed since it was shown, may have run, and `forgotten`: it ran, but nothing says any more how it went), Activity with all calls, only MCP and only CLI. The ones called `many`, `long` and `hostile` show extremes: 14 requests, a very long name, text that tries to fool the reader. Text in a box was written by an agent or a service.
- `4-the-rest`: made of the design kit. Agents: the list (`agents`, with none, with only one that waits, and `many`), an agent's own page (`agent`, `agent-open` with every fold open, `agent-waiting`, `agent-disconnected`), the sheet for its level on a phone (`agent-sheet`), and `extreme` with names that try to fool the reader. Machines (with some, none, and 50 with long names), not allowed, not found (`inside`: the navigation stays), and a page that broke. No approved screen shows an agent that waits, Machines or the errors, so they follow the kit's own patterns.
- `5-device`: connecting a machine (`/device`) and signing in again (`/renew`), made of the design kit. The numbers are those of the approved drawings in `auth-uptonm-dev/device-drawings`. Different on purpose: it says "machine", shows the name and the system that the machine gave itself, and has no "Switch account". New are `44` (the way on to Home Connection), `45` (a link with an unknown code) and the ones called `long`.
- `6-home-connection`: `agent-tools home-connection install` and what the pages show around it (#73). `terminal-install` and `terminal-uninstall` are the real output of a run in a throwaway Debian, with only the app's address replaced. `setup`: the one command. `plan`: what will be made on Cloudflare, which the command's link leads to. `online`: when it's done. `no-answer`: a device that doesn't answer. The pages were taken before #69 was merged.

Pictures of a step are taken before its pull request is merged.
