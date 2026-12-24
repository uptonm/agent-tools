# Pictures of the new design in the real app

One folder for each step, in the order the steps go live. Phone pictures are 390 px wide, desktop pictures 1280 px, both at 2x. They come from the real app with sample data, never from a real account.

The approved screens to compare with are in `screens/` on the `design-kit` branch.

- `1-base`: the frame, navigation, fonts, colors and logos (#53). What is inside the pages still has its old arrangement. Steps 2 to 4 replace it.
- `design-kit`: the page "not allowed", the first one that is made of the design kit's own components.
- `2-connectors`: made of the design kit. The list of what's connected, the page to add one, a page for each connector (new, connected, signed out, not working, locked, offline), Home Connection in every state and its Cloudflare plan.
- `3-approvals-activity`: made of the design kit. The list of approvals, one request in every state (waiting, running, done, failed, denied, out of time, changed since it was shown, may have run, and `forgotten`: it ran, but nothing says any more how it went), Activity with all calls, only MCP and only CLI. The ones called `many`, `long` and `hostile` show extremes: 14 requests, a very long name, text that tries to fool the reader. Text in a box was written by an agent or a service.
- `4-the-rest`: **from before the design kit**, new ones follow. Agents, one agent, Machines, not allowed and not found.

Pictures of a step are taken before its pull request is merged.
