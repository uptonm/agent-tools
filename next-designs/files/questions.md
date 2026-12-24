# Questions for Mike

## 1. Are Specs and Artifacts two modules, or one?

**My pick: two modules, with two pages.** A spec needs your yes and stays. An artifact needs nobody's yes and goes away. In one list, fifty specs would drown in pictures. They share only the way a text is shown.

## 2. May Agent Tools write to your repos on GitHub?

Today its GitHub app can only read. To save a spec that you approved, it needs to write, and GitHub gives that for a whole repo and not for one folder.

**My pick: yes, for the repos that have specs, straight to the main branch.** You already said yes in Approvals, so a pull request would ask you a second time. Only the step after your yes uses it, and no agent gets it. If a repo refuses direct commits, Agent Tools opens a pull request instead.

If no: Specs still works for reading, and a suggestion becomes a text that an agent on one of your machines commits.

## 3. Is Cloudflare R2 fine, although it needs a checkout and has no hard stop?

| | Cloudflare R2 | Vercel Blob, on the free plan |
| --- | --- | --- |
| Free space | 10 GB | 1 GB |
| Files added each month | 1 million | 2,000 |
| Files opened each month | 10 million | 10,000 |
| Past the free amount | It charges, about 2 cents for each GB a month | It never charges. It's closed for 30 days |
| To start | A subscription on your Cloudflare account, free up to those amounts | Nothing new, the site already runs there |

**My pick: R2, with our own limits below its free amount.** Vercel can never cost anything, but it holds a tenth, and a list full of pictures could use up its 10,000 openings. The free amount counts for your whole Cloudflare account, so tell us if something else of yours uses R2.

Checked on December 24, 2026: [R2 prices](https://developers.cloudflare.com/r2/pricing/), [R2 checkout](https://developers.cloudflare.com/r2/get-started/), [Cloudflare's alerts, which don't stop anything](https://developers.cloudflare.com/billing/manage/budget-alerts/), [Vercel Blob](https://vercel.com/docs/vercel-blob/usage-and-pricing).

---

# For Claude: where this touches other topics

- **Phone navigation:** it has five places, and several topics want one. The pictures keep today's five, with Specs and Artifacts under More.
- **Approvals:** a suggestion has no clock, and Deny can take a sentence. Both are new for that page. Rules in Memory change in the same way, so they should look and work the same.
- **Tasks:** if an artifact on an open task should wait for the task, that needs a rule on both sides. It's under "Not decided yet".
- **Design kit:** `DiffView` shows lines of code. A spec needs whole sentences with the changed words marked, so the kit needs a second one for text. In the pictures it's `.f-diff`, made of the kit's own colors.
