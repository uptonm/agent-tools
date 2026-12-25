# How a worker pushes without Mike's GitHub sign-in

**Not built, and I tried nothing.** For step 5 (UPT-253), from public docs and our code. The aim: a worker reads its repo, pushes only to its branch `tasks/…` and opens a pull request, with no sign-in of Mike's.

**New:** Mike has GitHub Pro, and in `uptonm/agent-tools` a ruleset lets `main` only take pull requests. Only our app goes around it.

## 1. What GitHub can limit

**No token knows branches.** A fine-grained token, an app's token, a deploy key and a second account get whole repos ([tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations), [apps](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app), [keys](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys), [accounts](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-user-account-settings/permission-levels-for-a-personal-account-repository)). **Only a ruleset knows branch names** ([rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)).

**A token that can push can do more.** A push needs "Contents" on write, which also lets a token ([list](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps#repository-permissions-for-contents)):

- **Merge its own pull request,** while the rule wants no approval.
- **Publish, change or delete a release.** `agent-tools upgrade` installs the newest one. No rule covers a release's files.
- **Push a workflow file,** which Actions runs with the repo's secrets ([docs](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token#modifying-the-permissions-for-the-github_token)). GitHub refuses that to an app's token without the Workflows permission ([docs](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app)).

## 2. The ways

**A. The push goes through Agent Tools.** No GitHub token reaches the worker. Its `git push` goes to our site, which reads the branch names in the push ([git](https://git-scm.com/docs/http-protocol)) and passes on only its run's `tasks/…`. Vercel takes 4.5 MB, or 20 MiB in beta ([docs](https://vercel.com/docs/functions/limitations), [beta](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib)).

**C. GitHub's own rules, and a one-hour token.**

- **Who gives the token:** the site, in a new tool. One repo, one hour, only Contents on write ([docs](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)). Only for an agent that may push there, only when the repo has the rules below, with a line in Activity.
- **How `git` gets it:** as its password ([docs](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation)), from a helper that git asks by itself ([git](https://git-scm.com/docs/gitcredentials)): `agent-tools github credential`. The pull request stays `agent-tools github create-pr`, so no agent needs `gh`.
- **The bypass counts for the app, not for a token.** The list names an app ([docs](https://docs.github.com/en/rest/repos/rules)), so any token of our app goes around the rule.
- **So a second app, for all agents that push,** the lead and the workers alike, with Contents only and on no bypass list. GitHub then holds their tokens, whatever our code does. Mike registers it and puts **one new key** into Vercel ([docs](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)). About 30 lines.
- **So that no agent merges with it: "Restrict updates" on `main`.** Only the bypass list then changes `main`: `merge-pr` and Specs. One tick, no code. The docs say "push" ([docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#restrict-updates)), so a merge has to be tried. If it fails: a required check that only our first app sets ([docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-status-checks-to-pass-before-merging)), about 40 lines.
- **Mike still merges on GitHub,** as Specs asks him to. The list has a mode for pull requests only ([docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository#granting-bypass-permissions-for-your-branch-or-tag-ruleset)): with admins in it, he can merge and still can't push. Only once his sign-in is off T3 Code's machine.
- **Releases:** the site hands out a release's files only if Mike or Actions uploaded them. About 10 lines.
- **Tags:** a second ruleset leaves every tag to its bypass list, so no agent makes a release. GitHub Actions has to be on it, or our `release` job can't make its tag. The docs list apps and don't name Actions ([docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository#granting-bypass-permissions-for-your-branch-or-tag-ruleset)), so that's a try. It opens little: only that job, on a push to `main`, has a token that writes, and the agents' app can't push a workflow file.
- **Other branches stay open.** `tasks/…` is in the worker's text and the spec, not in a rule. A merge names the commit that was read and tested, so a branch that somebody changed isn't merged.

**Whoever controls the machine can,** in A, push to its run's branch and open a pull request. In C, also push to or delete any branch but `main`, and delete a release. In neither: `main`, a merge, a workflow file.

## 3. The same machine

**Only another user account, a sandbox the worker can't leave, or another machine keeps a worker from a sign-in.**

- **Can't wait:** Mike's `gh` and git sign-in leave T3 Code's machine. No way here holds without that.
- **Can wait for step 5's check:** a user of their own for the workers. Until then, a worker that reads the lead's Agent Tools sign-in can do what the lead may, such as merge, and Activity shows it under the lead's name.

## 4. Cost, and my pick

| | Code | Money | New keys | Mike does himself | To try |
| --- | --- | --- | --- | --- | --- |
| **A** | About 500 lines | None | None | Signs `gh` out there | A push through Vercel |
| **C** | About 250 lines | Pro, which he has | **One, for the agents' app** | **Registers the app, sets the rules in each repo,** signs `gh` out there | Five things |

**The five,** on an empty test repo (UPT-168): `main` refuses the second app. "Restrict updates" refuses a merge. The tag rule refuses a new release and lets Actions make its tag. A workflow file is refused. Mike can merge and can't push.

**My pick is C with a second app.** Half the code, every part is in GitHub's docs, and GitHub holds `main` even when our code is wrong. Mike's settings and the five tries come first, with no code. If one fails, A. **A stays the tighter one:** an agent gets nothing of GitHub's, and only its own branch. If step 5's check wants that, A goes in front, and the app and the rules stay.

**Decided on December 25, 2026:** C with a second app is the direction for step 5. That's Claude's pick. Mike gets his part as one short list when step 5 comes.

**Open, and Mike's to settle:** going live by hand, when GitHub's minutes are used up. He decided that the site and the CLI always go out together, by hand if need be. With C, the CLI's release has to come from him or from Actions. So an update that doesn't change the CLI could still go live by hand. One that does would wait for new minutes or for his click. Until step 5, nothing changes.

**For Mike to decide:** that his GitHub sign-in leaves T3 Code's machine, the second app with its key, and the rules in each repo.
