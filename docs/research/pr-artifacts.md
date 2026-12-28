# GitHub's pull request artifacts, for our evidence

UPT-420, a spike, December 28, 2026. Nothing here is decided, and no worker builds by it.

**Verdict: use them as an extra, never as the only place.** Keep the pull request's text as it is, complete by itself. Let `bun run pull-request` also publish what the text has to cut today, starting with the coverage tables. Require nothing while this is a preview.

A pull request artifact is a Markdown or HTML document next to a pull request, in an **Artifacts** tab of its own. It isn't a GitHub Actions artifact, which is what `ci.yml` passes between jobs.

**Sources.** "Tried" means on [pull request 209](https://github.com/uptonm/agent-tools/pull/209), with made-up data. The rest is from [GitHub's how-to](https://docs.github.com/en/pull-requests/how-tos/review-pull-requests/adding-artifacts-to-a-pull-request), [its REST reference](https://docs.github.com/en/rest/pulls/artifacts), the [`gh-pr-artifact` README](https://github.com/github/gh-pr-artifact) (0.5.1) and the [feedback thread](https://github.com/orgs/community/discussions/214960).

## Who has to turn what on

- **It's per account.** Profile picture, **Feature preview**, **Pull Request Artifacts**, **Enable**. There's no setting for a repo or an organization. Mike has to do this to see the tab.
- **Publishing needed nothing new (tried).** The worker's `gh` sign-in, a classic token with `repo`, got `201 Created`. That sign-in is Mike's account, so this doesn't show whether another account can publish without the preview, or whether Mike's has it on.
- **Terms.** GitHub's [Beta Previews terms](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#k-beta-previews): it may change at any time, has had less security auditing, and is used at our own risk.

## Who sees them

- **Signed out, nobody (tried):** the tab's address redirects to the conversation, and the API answers 401.
- **Treat them as public.** The repo is public, so expect anybody signed in to GitHub to read them. Not tried with a second account.
- **Attached pictures are public** without a sign-in (tried), like the pictures in our texts.
- So the rule for pictures holds here too: made-up data only. An artifact keeps its earlier versions, so a mistake doesn't go away by publishing again.
- The GitHub mobile app doesn't show the tab. GitHub says it's planned, without a date.

## How one behaves

| Question           | Answer                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Same name again    | A new version of the same artifact (tried). The name belongs to who published it, and its type never changes           |
| Commit             | Whatever the publisher says. **GitHub doesn't check it:** 40 zeros and an old commit of `main` were both taken (tried) |
| No commit          | The REST call ties it to none, and then it counts as current after every push. The extension takes the head instead    |
| Update without one | Keeps the commit it had (tried)                                                                                        |
| After a new push   | Tied to the old commit, it leaves the API's default list (tried). No mark "stale" is documented                        |
| Size               | A text of 1,048,577 letters was taken (tried). A pull request's text stops at 65,536                                   |
| Attachments        | Images up to 10 MB, videos up to 100 MB or less by plan, 50 for each command of the extension                          |
| Kept for how long  | Not documented                                                                                                         |
| Delete             | For good, with all versions. Somebody with write access can delete or edit anybody's                                   |
| HTML               | Scripts don't run, and only pictures inside the file load, by users' reports. GitHub says it's looking at scripts      |

So an HTML coverage report with several pages and scripts won't work. Markdown does.

## How a worker would publish

| Way                                   | For us                                                                                                                                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **REST, from `bun run pull-request`** | **Take this.** One `gh api --method PUT` for each artifact, with `commit_oid` always set. Pictures go up with our own `attachments.ts`, as now. No new key, no new program                                   |
| `gh-pr-artifact` extension            | Good by hand. It's one more program on each worker, young, and does nothing that we need beyond the call above                                                                                               |
| GitHub MCP Server 2.3.0 or later      | Off by default, and one more server to set up for each agent. Not needed                                                                                                                                     |
| GitHub Actions                        | No. Text needs `pull-requests: write`, and attachments also `contents: write`, by the extension's README. Our test job runs the branch's code and only reads. More access for it weakens that, and is Mike's |

**Forks.** A fork's `pull_request` run gets a read-only token, so it can't publish. Never publish from `pull_request_target` or `workflow_run` with anything a fork made. Whether a fork's author can publish on their own pull request by hand isn't documented and wasn't tried. So an artifact counts only if `creator` and `updated_by_actor` are accounts we expect, and even then it's what somebody says, not proof. The required checks stay the proof.

## What goes where

| Evidence                            | Pull request text (always)        | Artifact                                                           |
| ----------------------------------- | --------------------------------- | ------------------------------------------------------------------ |
| What changes, spec, issues          | All of it                         | Never                                                              |
| Pictures, desktop and phone         | The pages the change is about     | `pictures`: every page that differs, which the text now only names |
| CLI and tool output                 | What matters most                 | `calls`: the rest                                                  |
| Coverage                            | The one-line figure and the areas | `coverage`: every changed file                                     |
| Test results                        | Nothing: the Checks tab has them  | Never                                                              |
| Checked by hand or on the live site | One or two sentences              | `verification`                                                     |
| Deliberate break                    | One sentence: what turned red     | `break-proof`                                                      |
| Audit tables                        | The conclusion                    | `audit`. What has to last goes in `docs`                           |
| CI timings before and after         | The two numbers                   | `timings`                                                          |
| Review findings                     | Comments on lines, as now         | Never: they can't be resolved there                                |
| Questions for Mike                  | Never: Approvals                  | Never                                                              |

Today's pictures are 1280 wide on a desktop and 390 on a phone. 19 of the last 80 merged texts left something out for room.

**Names:** lowercase, with dashes, one for each kind, as above. No commit or date in a name, so publishing again makes a new version. The first line of each says which commit it's about.

**By kind of pull request:** a page has `pictures` and `coverage`. The server has `coverage`, and `verification` if something was checked by hand. A connector also has `calls`. CI has `timings` and `break-proof`. A change of text only has none.

## Coverage

- **Don't measure it in CI.** Ours counts what runs in every process a test starts, on a copy of the code, for both versions. That's about 20 minutes. A whole CI run of a pull request takes about 7 (median of the last 30 that passed).
- Bun's own `--coverage` would be a second number that misses those processes, would need the six parts joined, and would slow each. Not measured here.
- **Publish what the worker already made.** It's one call, and costs CI nothing.
- Artifacts don't make anybody measure it: 46 of the last 80 merged texts say "Not measured".

## Making sure they're there

**Not while it's a preview.** The command that writes the text publishes them, so there's nothing to remember in a brief or a template. If publishing fails, it says so and goes on.

If Mike wants a check later, make it a warning first, in `check.ts`. Reading the list should need no more than the job's `pull-requests: read`, though that wasn't tried. A branch runs its own copy of the check, so it catches forgetting and nothing else. Publishing starts no run, so it needs the same "run CI again" that the text has. To show that it can fail, give it made-up lists with:

1. no artifact,
2. one tied to an older commit,
3. one tied to no commit, which stays in the default list after every push and would pass a check that only looks for the name,
4. the right name from another account,
5. the preview answering 404 or 503, which must pass with a warning.

## If the preview changes or goes

Nothing that a reader needs is only in an artifact, so nothing breaks. The command warns, and we take the few lines out.

**Don't:** copy the text into an artifact, move pictures or the coverage figure out of the text, require an artifact for a merge, publish from Actions, rely on HTML scripts, or take the commit label as proof.

## The first slice, if Mike says yes

`bun run pull-request` publishes `coverage`, with the table of every changed file, tied to the commit, and links it under the figure in the text.

- With a fake GitHub: the call has the commit; publishing again uses the same name; a 404 or 500 leaves the pull request's text whole and the command successful; a run with `--skip coverage` publishes nothing.
- Seen once: the tab of a real pull request shows the table.
- Then `pictures` and `calls`, the same way.

It changes the format of our pull requests, so it waits for his yes. It needs no `.github` change, key or setting beyond his own preview switch.

## Left on pull request 209

The test artifacts are still there, with made-up data: `preview-test`, `preview-html`, `preview-html-page`, `preview-size`, `preview-no-commit`, `preview-unknown-commit` and `preview-foreign-commit`. Deleting waits for Mike. One made-up checkerboard picture was attached, which can't be removed.
