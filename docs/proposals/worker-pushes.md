# How a worker pushes without Mike's GitHub sign-in

**Not built, and nothing here was tried.** A proposal for step 5 (UPT-253), from the public docs of GitHub, Vercel and git, and from our code.

The aim: a worker reads its repo, pushes only to its branch `tasks/…` and opens a pull request. It has no sign-in of Mike's. Merging stays with the lead and the second reader.

## 1. Can a GitHub token be limited to some branches?

No. None of them knows branches.

- **Fine-grained token:** chosen repos and permissions. For a personal repo only its owner can make one, so it would be Mike's ([docs](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens#fine-grained-personal-access-tokens-limitations)).
- **Token of a GitHub App:** chosen repos and permissions, for one hour ([docs](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app)).
- **Deploy key:** one repo, to read or to write ([docs](https://docs.github.com/en/authentication/connecting-to-github-with-ssh/managing-deploy-keys)).
- **A second account:** on a personal repo a collaborator always reads and writes ([docs](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-personal-account-on-github/managing-user-account-settings/permission-levels-for-a-personal-account-repository)).
- **Only a ruleset knows branch names.** It can leave every branch but `tasks/**` to admins ([rules](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets)). For a private repo that needs GitHub Pro, and so does branch protection ([docs](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets)).

**One more hole, in every way below.** A branch can carry a file in `.github/workflows`. Actions runs it on the push, with the repo's secrets and a token that the file can ask write access for ([docs](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token#modifying-the-permissions-for-the-github_token)). So "only `tasks/…`" must also mean "no workflow files". GitHub refuses those to an app's token that was made without the Workflows permission ([docs](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/choosing-permissions-for-a-github-app)). The docs name no such limit for a deploy key.

## 2. Three ways

**A. The push goes through Agent Tools.**

- **Key:** the GitHub App's, which the site has. For each push it makes a one-hour token for that repo, with Contents and without Workflows. No GitHub key is on the worker's machine.
- **The worker calls** plain `git push` and `git fetch`, with a remote on our site. `git` itself can do it: a push over HTTPS names every branch it changes before the files ([git](https://git-scm.com/docs/http-protocol)). The site refuses all but `tasks/…` and passes the rest to GitHub. Our CLI only gives git the worker's Agent Tools sign-in as the password. The pull request is `agent-tools github create-pr`, which exists.
- **Size:** Vercel takes 4.5 MB, and 20 MiB with a setting in beta ([limits](https://vercel.com/docs/functions/limitations), [beta](https://vercel.com/changelog/vercel-functions-now-support-request-bodies-up-to-20mib)). A push carries only what's new.
- **Whoever controls the machine can** push anything to any `tasks/…` branch and open pull requests. Not `main`, no merge, no workflow file.

**B. A second repo for tasks, and a copier.**

- **Key:** on the worker's machine, a deploy key that writes only `<repo>-tasks`. The copier holds one that writes the real repo.
- **The worker calls** plain `git push`, with no size limit.
- **The copier** needs real `git`, so it can't be the site. It runs on Boris itself, outside T3 Code's machine, copies `tasks/…` over and drops what touches workflows.
- **Whoever controls the machine can** do the same as in A.

**C. GitHub's own rule.**

- **Key:** the site hands the worker a one-hour app token for its repo, without Workflows. A ruleset in each repo leaves all but `tasks/**` to admins. The worker uses plain `git` and `gh`.
- **Whoever controls the machine can** do the same as in A, and change or close any pull request. That the rule also refuses a merge into `main` has to be tried once.

**With an organization, later:** a second account that can only read forks the repo and opens pull requests from there. That takes no code, and Actions gives such a pull request a read-only token and no secrets ([docs](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#workflows-in-forked-repositories)).

## 3. `gh` on the same machine

Whatever runs as the same user reads `gh`'s token, git's saved password and the SSH keys. A git hook or `GH_TOKEN` only stops mistakes. **Only another user account, a sandbox that the worker can't leave, or another machine keeps a worker from a sign-in.** In T3 Code, the lead, the reviewers and the workers are one user on one machine today.

- **Mike's `gh` and git sign-in leave T3 Code's machine.** He keeps them on Boris itself and on his laptop, which that machine can't read.
- **The lead and the second reader use Agent Tools instead,** such as `agent-tools github merge-pr`, each with its own sign-in from step 5. Merging is on for them and off for workers. `bun run pull-request` uses `git push` and `gh` today, and has to learn the new way.
- **That's still no wall between a worker and the lead** while both are one user: each can read the other's Agent Tools sign-in, as [the spec](../specs/cli-identities.md) says. A wall needs a user or a machine of their own for the workers. Whether T3 Code can start a worker as another user isn't known, and belongs to the security check of step 5.

## 4. Cost, and my pick

| | Code | Money | Build minutes | New keys | Mike does himself |
| --- | --- | --- | --- | --- | --- |
| **A** | About 500 lines | None | None | None | Signs `gh` out there |
| **B** | About 400 lines, a job on Boris | None | None | **Two for each repo** | **A repo and two keys for each repo** |
| **C** | About 150 lines | **GitHub Pro, about 4 dollars a month ([price](https://github.com/pricing))** | None | None | **Buys Pro, sets the rules in each repo** |

**My pick is A.** It needs no money, no new key and no new account. The limit is ours, next to every other one, with a row for each agent and a line in Activity. GitHub's key never reaches a machine that workers run on. Its risk is that nobody has pushed through Vercel yet, so that try comes first, on a preview. If it fails, C is next: the least code, and GitHub keeps the rule itself.

**For Mike to decide:** that his GitHub sign-in leaves T3 Code's machine, and whether GitHub Pro is worth it if A fails.
