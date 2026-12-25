# Runners at home

> **Unfinished.** The parts without a machine are tested. The whole on a real LXD, and a try to break it, are still to come.

GitHub Actions jobs of Mike's private repos run on Boris, his home server. Each job gets a fresh virtual machine that's thrown away afterwards. This folder has everything for that. Nothing else in the repo uses it, and it uses nothing else here, so it can move into a repo of its own.

## How it works

```
GitHub  <--- asks every 10 seconds ---  service (user `runners`, has the app's key)
                                           |  look, start, stop
                                        helper (root, only talks to LXD)
                                           |
                                        one virtual machine for one job, on a network of its own
```

1. The service asks GitHub which jobs wait for `home-linux-x64`. GitHub never calls Boris, so no port is open.
2. It registers a runner that takes one job, and asks the helper for a machine.
3. The machine takes the job, and switches off when it's done. LXD then deletes it, with its disk.

It remembers nothing. GitHub's list of runners and LXD's list of machines say everything, so it goes on after a crash.

## Every day

| What                     | How                                                                                                                                      |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| How is it doing?         | `runners` on Boris                                                                                                                       |
| Add a repo               | One line under `[repos]` in `/etc/runners/runners.conf`, and let the app into it: GitHub > Settings > Applications > the app > Configure |
| Let its jobs use Boris   | `runs-on: ${{ vars.LINUX_RUNNER \|\| 'ubuntu-24.04' }}` in its workflow, and its variable `LINUX_RUNNER` on `home-linux-x64`             |
| Give runners more memory | `memory_gb` in the same file. Nothing has to restart                                                                                     |
| A job misses a program   | Add it in `image/build.sh`, then `setup.sh files` and `setup.sh image`                                                                   |
| Take it all away         | `setup.sh undo`, then delete the app on GitHub                                                                                           |

A public repo is refused, and one that becomes public is no longer served from the next look on. Its running job is stopped.

## Back to GitHub's machines

If Boris is off, or for any other reason:

1. **Delete the variable `LINUX_RUNNER`** in the repo: Settings > Secrets and variables > Actions > Variables. For Agent Tools: https://github.com/uptonm/agent-tools/settings/variables/actions, or `gh variable delete LINUX_RUNNER -R uptonm/agent-tools`.
2. **Cancel runs that already wait** for Boris, and start them again. A job keeps the place that it was queued with, and on `main` the next run waits for the one before.

To go back to Boris, make the variable again with `home-linux-x64`.

Only Linux jobs ask for this variable. A Mac job says `runs-on: macos-…` by itself, and nothing here ever takes it.

## What looks after itself

- **Starts with Boris,** and starts again after a crash.
- **A new image every Sunday,** from a fresh Ubuntu with the newest runner. GitHub refuses runners that are more than 63 days behind. Before an image is used, a machine made from it tries to reach Boris, the router and others at home. If anything answers, the old image stays.
- **Old images and machines go by themselves.** All of it is in one file of 120 GB. When that's full, jobs fail, and nothing else on Boris does.
- **It says when it's broken,** to a "Push" monitor in Uptime Kuma: once a minute that it's fine, or what's wrong. If Boris itself is off, and Uptime Kuma runs there too, nobody says so.

## What a job can and can't do

- **It reaches the internet, and nothing at home.** `lib/firewall.sh` drops everything to private addresses, to Boris, and to home's own address on the internet. There's no IPv6. The rules are put in again every 30 seconds and before each machine, and without them none starts.
- **It meets no other job.** Each machine has its own network, and nobody else is on it. LXD's own protection between neighbours on one network had holes in 2026.
- **It can't ask LXD for anything,** and once a job runs, nothing on Boris asks the inside of its machine anything.
- **The way out would be a hole in the virtual machine itself,** in Linux' KVM or in QEMU. So keep Boris updated.

The service isn't root. Whoever takes it over has the app's key, and can start and stop machines for jobs. It can't choose what kind of machine, reach another machine, or get to LXD.

## The app's key

GitHub has no smaller right for this on a personal account: registering a runner needs "Administration" of the repo. So **with the key, somebody can do almost everything to the repos that the app is let into:** delete them, make them public, or add a key of their own that can push to `main`. For Agent Tools, that also puts something live. It can't do anything to other repos or to the account.

- It's in `/var/lib/runners/app.key`, readable only by the user `runners`, and nowhere else. It comes straight from GitHub: see `lib/app_page.py`.
- No job ever sees it. A job's machine gets a key for that one job.
- If it may have leaked: GitHub > Settings > Developer settings > GitHub Apps > the app > delete it. Then `setup.sh undo`, or make a new one.
- In a GitHub organization, a much smaller right would do, which can only manage runners. That would mean moving the private repos into one.

## How many jobs at once

One job gets 4 GB of memory and 4 processor threads, and its machine takes half a GB more. Measured on December 25, 2026: a check job of Agent Tools holds 1.7 GB at most, and uses between 0.5 and 1.6 processor cores on average.

| Boris has | Runners get about | Jobs at once | What limits it                                                           |
| --------- | ----------------- | ------------ | ------------------------------------------------------------------------ |
| 32 GB     | 9 GB              | 2            | Memory                                                                   |
| 64 GB     | 40 GB             | 8            | Both                                                                     |
| 96 GB     | 40 GB is enough   | 8            | The processor: 16 cores, 32 threads, and T3 Code's machine has 8 of them |

With 96 GB, give each job more instead: `job_memory_gb = 8` and `memory_gb = 68` are 8 jobs too. `setup.sh look` says how much is free for runners.

## A second machine

**Another Linux server** gets this folder too, with its own `name` and the same `label`. Both see on GitHub which jobs have a machine already, so they share the work without knowing each other. Give it its own key: one app can have several.

**A Mac Studio** needs a second helper next to `lib/vms.py`, which starts macOS machines with Tart instead of LXD. `service.py`, `plan.py` and `github.py` stay. It gets its own label, such as `home-mac`, and Mac jobs a variable of their own, `MAC_RUNNER`. Apple allows two macOS machines at a time on one Mac. Its Linux machines would be ARM, so x64 jobs stay on Boris.

## Files

| Where                                                          | What                                                |
| -------------------------------------------------------------- | --------------------------------------------------- |
| `runners.conf`                                                 | The settings as they come                           |
| `setup.sh`                                                     | Sets it up in steps, and takes it away              |
| `prompt.txt`                                                   | What Mike gives to the agent that has sudo on Boris |
| `lib/service.py`, `plan.py`, `github.py`                       | The service                                         |
| `lib/helper.py`, `vms.py`, `lxd.py`, `image.py`, `firewall.sh` | What runs as root                                   |
| `image/`                                                       | What goes into the image for jobs                   |
| `tests/`                                                       | `python3 -m unittest discover runners/tests`        |

It needs Python 3.9 and nothing that has to be installed. `tests` use a stand-in for GitHub. The rest was tried on a whole Ubuntu with a real LXD.
