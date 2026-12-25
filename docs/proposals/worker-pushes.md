# How a worker pushes without Mike's GitHub sign-in

**Not built, and I tried nothing.** For step 5 (UPT-253), from public docs and our code. The aim: a worker reads its repo, pushes only to its branch `tasks/…` and opens a pull request, with no sign-in of Mike's.

**New:** Mike has GitHub Pro, and `uptonm/agent-tools` has a ruleset. `main` only takes pull requests, and only our app goes around that.

## 1. What GitHub can limit

**No token knows branches.** A fine-grained token, an app's token, a deploy key and a second account get whole repos ([tokens](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations), [apps](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app), [keys](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys), [accounts](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-user-account-settings/permission-levels-for-a-personal-account-repository)). **Only a ruleset knows branch names** ([rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)).

**A token that can push can do more.** A push needs "Contents" on write, which also lets a token ([list](https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps#repository-permissions-for-contents)):

- **Merge its own pull request,** while the rule wants no approval.
- **Publish, change or delete a release.** `agent-tools upgrade` installs the newest one. No rule covers a release's files.
- **Push a workflow file,** which Actions runs with the repo's secrets ([docs](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token#modifying-the-permissions-for-the-github_token)). GitHub refuses that to an app's token without the Workflows permission ([docs](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app)).

## 2. The ways

**A. The push goes through Agent Tools.** No GitHub token reaches the worker. Its `git push` goes to our site, which reads the branch names in the push ([git](https://git-scm.com/docs/http-protocol)) and passes on only its run's `tasks/…`. Vercel takes 4.5 MB, or 20 MiB in beta ([docs](https://vercel.com/docs/functions/limitations), [beta](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib)).

**B. A second repo and a copier.** Out: two keys and a repo for each repo.

**C. GitHub's own rules, and a one-hour token.**

- **Who gives the token:** the site, in a new tool. One repo, one hour, only Contents on write ([docs](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)). Only for an agent with a run in that repo, only when the repo has the rules below, and with a line in Activity.
- **How `git` gets it:** as its password ([docs](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/authenticating-as-a-github-app-installation)), from a helper that git asks by itself ([git](https://git-scm.com/docs/gitcredentials)): `agent-tools github credential`. A worker needs no `gh`: the pull request stays `agent-tools github create-pr`.
- **The bypass counts for the app, not for a token.** The list names an app ([docs](https://docs.github.com/en/rest/repos/rules)), and nothing narrows that. So a worker's token from our app goes around the rule. Two ways out:
  - **A second app for workers** (my pick), with Contents only and on no bypass list. GitHub then holds a worker's token, whatever our code does. Mike registers it and puts **one new key** into Vercel ([docs](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)). About 30 lines.
  - **No bypass, and Specs opens pull requests.** No new key, about 100 lines. Worker and site stay one app, kept apart by one line of our code.
- **So that no worker merges,** one of:
  - **"Restrict updates" on `main`** (my pick): only the bypass list changes `main`, so only `merge-pr` and Specs. One tick, no code. The docs say "push" ([docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#restrict-updates)), so a merge has to be tried.
  - **A required check that only our first app sets** ([docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets#require-status-checks-to-pass-before-merging)). About 40 lines, and a permission that Mike accepts. Next if the first fails.
  - **One approval by another app.** No: the docs don't say that an app's approval counts ([docs](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/approving-a-pull-request-with-required-reviews)).
- **Other branches and tags:** a second ruleset leaves all but `tasks/**`, and every tag, to the bypass list.
- **Releases:** the site hands out a release's files only if Mike or CI uploaded them. About 10 lines.

**Whoever controls the machine can,** in A, push to its run's branch and open a pull request. In C, also push to or delete any `tasks/…` branch, and delete a release. In neither: `main`, a merge, a workflow file.

## 3. The same machine

**Only another user account, a sandbox the worker can't leave, or another machine keeps a worker from a sign-in.**

- **Can't wait:** Mike's `gh` and git sign-in leave T3 Code's machine. No way here holds without that.
- **Can wait for step 5's check:** a user of their own for the workers. Until then, a worker that reads the lead's Agent Tools sign-in can do what the lead may, such as merge, and Activity shows it under the lead's name.

## 4. Cost, and my pick

| | Code | Money | New keys | Mike does himself | To try |
| --- | --- | --- | --- | --- | --- |
| **A** | About 500 lines | None | None | Signs `gh` out there | A push through Vercel |
| **C** | About 250 lines | Pro, which he has | **One, for the workers' app** | **Registers the app, sets two rulesets in each repo,** signs `gh` out there | Four things |

**The four:** `main` refuses the second app. "Restrict updates" refuses a merge. The tag rule refuses a new release. A workflow file is refused.

**My pick is now C with a second app.** Half the code, every part is in GitHub's docs, and GitHub holds `main` even when our code is wrong. Mike's settings and the four tries come first, with no code. If one fails, A.

**A stays the tighter one:** a worker gets nothing of GitHub's, and only its own branch. If step 5's check wants that, A's gate goes in front, and the app and the rules stay.

**For Mike to decide:** that his GitHub sign-in leaves T3 Code's machine, the second app with its key, and the rules in each repo.
