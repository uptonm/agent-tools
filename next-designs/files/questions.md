# Questions for Mike

> **Answered on December 24, 2026.** Mike said yes to all six parts, with these picks and with Claude's ten decisions. The specs have them now, and they count. This page stays as the record of what was asked. Question 3 was looked up again after his yes, and its pick changed. Vercel Blob, with our own limits, is settled since then.

## 1. Are Specs and Artifacts two modules, or one?

**My pick: two modules, with two pages.** A spec needs your yes and stays. An artifact needs nobody's yes and goes away. In one list, fifty specs would drown in pictures. They share only the way a text is shown.

## 2. May Agent Tools write to your repos on GitHub?

Today its GitHub app can only read. To save a spec that you approved, it needs to write, and GitHub gives that for a whole repo and not for one folder.

**My pick: yes, for the repos that have specs, straight to the main branch.** You already said yes in Approvals, so a pull request would ask you a second time. Only the step after your yes uses it, and no agent gets it. If a repo refuses direct commits, Agent Tools opens a pull request instead.

If no: Specs still works for reading, and a suggestion becomes a text that an agent on one of your machines commits.

## 3. Where are the files kept?

**Checked again on December 24, after Claude said that your Vercel account is on Pro.** The first table compared R2 with Vercel's free plan, which isn't yours.

| | Vercel Blob, on your Pro plan | Cloudflare R2 |
| --- | --- | --- |
| Free amount | None of its own. It's charged from the first file, against the $20 of usage that Pro includes | 10 GB, 1 million files added and 10 million opened a month |
| What 9.2 GB costs, which is the most our limits allow | About 40 cents a month to store and add, and about 26 cents for each GB you open | Nothing |
| Does the included usage cover it? | Yes. You use about $3 of the $20, so about $17 is left each month | Doesn't apply |
| Does a spending limit stop it? | No. It warns. Set to pause, it takes the whole site offline, and stored files go on costing | No. Cloudflare has alerts and no stop |
| Past what's free or included | About 2 cents for each GB a month, and more to open | About 2 cents for each GB a month, and opening stays free |
| To start | Nothing new, the site already runs there | A subscription on your Cloudflare account, with a checkout |

**My pick now: Vercel Blob, with our own limits.** It costs nothing extra as long as the rest of your Vercel usage stays under about $19 a month, and there's nothing to sign up for.

What's lost: R2 is free in itself, and Blob only because you don't use what you pay for. If your other usage ever passes $20, the files add up to about a dollar a month. With either one, only our own limits stop it.

Looked up: [Blob prices](https://vercel.com/docs/vercel-blob/usage-and-pricing), [the Pro plan's credit](https://vercel.com/docs/plans/pro-plan), [Spend Management](https://vercel.com/docs/spend-management), [prices by region](https://vercel.com/docs/pricing/regional-pricing), [R2 prices](https://developers.cloudflare.com/r2/pricing/). The prices are for the US East region. R2's storage price goes from 1.5 to 1.85 cents for each GB on January 1, 2027.

Not checked: whether your team has a spending limit set, and whether Flat Rate CDN is on. With it on, opening files costs less.

---

# For Claude: where this touches other topics

- **Phone navigation:** it has five places, and several topics want one. The pictures keep today's five, with Specs and Artifacts under More.
- **Approvals:** a suggestion has no clock, and Deny can take a sentence. Both are new for that page. Rules in Memory change in the same way, so they should look and work the same.
- **Tasks:** if an artifact on an open task should wait for the task, that needs a rule on both sides. It's under "Not decided yet".
- **Design kit:** `DiffView` shows lines of code. A spec needs whole sentences with the changed words marked, so the kit needs a second one for text. In the pictures it's `.f-diff`, made of the kit's own colors.
