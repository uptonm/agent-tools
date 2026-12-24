# What the spec's facts rest on

Looked up on December 24, 2026. Nothing was tried on a real account or a real iPhone.

| The spec says | From |
| --- | --- |
| T3 Code can be written to from outside, through its MCP address. A cloud app needs T3 Connect. A sign-in lasts 30 days | [T3 Code, Outside agents](https://github.com/pingdotgg/t3code/blob/main/docs/user/outside-agents.md) |
| Claude's scheduled tasks can be started with a web request. Each start is a new session, and the text sent along is marked as untrusted. 30 starts an hour for each task, 100 for the account. It's a research preview, and runs count against the subscription. **Not used:** [starting-work](../../starting-work/looked-up.md) found no way to stop such a run from outside | [Claude Code, Scheduled tasks](https://code.claude.com/docs/en/routines) |
| ChatGPT's tasks run at most once an hour on a paid plan and once a day on the free one. Only Gmail, Slack and GitHub can start one by an event | [OpenAI, Scheduled tasks in ChatGPT](https://help.openai.com/en/articles/10291617-scheduled-tasks-in-chatgpt) |
| Muse runs on its own timer. **The weakest one here:** no page of Meta's says that nothing else can start it, only that the pages found name no way. The roadmap says the same | [A walkthrough by a user](https://dev.to/ying_liao_0a481102ff971b4/automating-real-work-with-muse-connectors-scheduled-tasks-58co) |
| An iPhone shows notifications of a website only if it's on the Home Screen, and asks after a tap. The icon can show a number | [WebKit, Web Push on iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| A tap opens an exact page | [WebKit, Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/) |
| No buttons on it | [MDN's browser data](https://github.com/mdn/browser-compat-data/blob/main/api/Notification.json): Safari on iOS doesn't support `actions` |
| One without a sound | The same data lists `silent` from iOS 16.6. Not tried |
| A link from another app opens the browser and not the site on the Home Screen | [firt.dev, iOS PWA Compatibility](https://firt.dev/notes/pwa-ios/) |
| Agents post in Discord with the same bot | `packages/discord` here: one bot token for the server, and `discord_send_message` uses it. Each post needs an approval today, except one sent with the CLI |

## For whoever builds it

- The site already has a manifest with `"display": "standalone"`, which a website on the Home Screen needs. It has no service worker yet.
- The Home Screen app keeps its own sign-in, apart from Safari's.
- Safari ignores `tag`, so a new notification can't replace an old one. That's why the next ones are silent instead.
- The kit's header doesn't cut a long title, and it runs under the button. Task titles can be long, so the kit should cut them.
- The kit's split gives the list 340 px. That cuts "Create DNS record" next to an agent's name, so these pictures use 380.
- The chat bubble, the fold and the line to write in aren't in the kit. Its `Composer` has more than this page needs.
