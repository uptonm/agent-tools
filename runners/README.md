# Runners at home

> **Built, and off.** Nothing of this runs anywhere, and every job runs on GitHub's machines, until Mike decides about a GitHub organization: see [below](#a-personal-account-or-an-organization). Two reviews tried to break it. It still has to run once on a real LXD and with the real GitHub.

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

| What                     | How                                                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How is it doing?         | `runners` on Boris                                                                                                                                                   |
| Add a repo               | One line under `[repos]` in `/etc/runners/runners.conf`, and let the app into it: GitHub > Settings > Applications > the app > Configure                             |
| Let its jobs use Boris   | `runs-on: ${{ vars.LINUX_RUNNER == 'home-linux-x64' && 'home-linux-x64' \|\| 'ubuntu-24.04' }}` in its workflow, and its variable `LINUX_RUNNER` on `home-linux-x64` |
| Give runners more memory | `memory_gb` in the same file. Nothing has to restart                                                                                                                 |
| A job misses a program   | Add it in `image/build.sh`, then `setup.sh files` and `setup.sh image`                                                                                               |
| Take it all away         | `setup.sh undo`, then delete the app on GitHub                                                                                                                       |

A public repo is refused, and one that becomes public is no longer served from the next look on.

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

- **It reaches the internet, and nothing at home.** `lib/firewall.sh` drops everything to private addresses, to Boris, and to home's own address on the internet. It also drops everything that would leave through another way than Boris's own to the internet, such as a VPN, and packets with a false sender, whose answers would go to somebody at home. There's no IPv6. A service looks every 5 seconds whether the rules are still whole. They're also checked before each machine starts, and without them none does. When home's address on the internet changes, the new one can be reached for up to two minutes. If Boris itself goes out through a VPN, that address isn't home's, so don't do that.
- **It can't send mail,** and can't use a few old protocols (FTP, SIP, H.323, IRC, TFTP), because some routers open a port to home for them. All jobs together have 8,000 connections at most.
- **It meets no other job.** Each machine gets a new network, and nobody else is ever on it. LXD's own protection between neighbours on one network had holes in 2026.
- **It can't ask LXD for anything,** and once a job runs, nothing on Boris asks the inside of its machine anything.
- **The way out would be a hole in the virtual machine itself,** in Linux' KVM or in QEMU. So keep Boris updated. `setup.sh look` refuses an LXD without the fixes of December 18, 2026 that matter here.

The service isn't root. Whoever takes it over has the app's key, and can start and stop machines for jobs. It can't choose what kind of machine, reach another machine, or get to LXD.

**Who can send jobs here:** everybody who can push to one of the repos. A branch can say `runs-on: home-linux-x64` by itself, also without the variable, and it can change what a job does. They can also change the variable. So only let people and agents into these repos who may run something on Boris, in a machine like that.

## A personal account or an organization

GitHub has a small right for runners only in organizations. Both ways work, and `organization =` in `runners.conf` decides. **Nothing is set up yet: Mike decides later which one it is.**

|                            | Personal account: `organization =`                         | Organization: `organization = its-name`                                                                          |
| -------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Rights of the app          | "Administration" of its repos, to change. Actions, to read | "Self-hosted runners" of the organization, to change. Actions of its repos, to read                              |
| Runners belong to          | One repo each                                              | The organization. Every private repo in it that asks for the label can get one, also if it isn't under `[repos]` |
| Public repos               | The service refuses them                                   | GitHub refuses them too. If its setting for that is ever turned on, the service starts nothing                   |
| A repo becomes public      | Its running job is stopped                                 | Its running job may finish, for 3 hours at most                                                                  |
| Where the app is on GitHub | Settings > Developer settings > GitHub Apps                | The same, in the organization's settings                                                                         |

A repo that moves into an organization gets another name. Whatever trusts the old one has to change with it, such as the rule that lets Agent Tools' deploy in.

To change later: delete the app on GitHub, change `organization` and the lines under `[repos]`, take `/var/lib/runners/app.key` and `app.json` away, then `setup.sh app` and `setup.sh start`.

## The app's key

It's in `/var/lib/runners/app.key`, readable only by the user `runners`, and nowhere else. It comes straight from GitHub: see `lib/app_page.py`. No job ever sees it. A job's machine gets a key for that one job.

**What somebody could do with it:**

- **On a personal account, almost everything to the repos that the app is let into:** delete them, make them public, or add a key of their own that can push to `main`. For Agent Tools, that also puts something live.
- **In an organization, less:** read what the jobs of the chosen repos did, and change everything about the organization's runners: add their own, take others away, and decide which repos may use them, public ones too. A runner of their own can catch a job of any repo in the organization, and then do what that job may. So a deploy on `main` is still in reach, but it can't delete a repo, make it public or push by itself.

If it may have leaked: delete the app on GitHub, which ends the key at once. Then `setup.sh undo`, or make a new one.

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

| Where                                                          | What                                         |
| -------------------------------------------------------------- | -------------------------------------------- |
| `runners.conf`                                                 | The settings as they come                    |
| `setup.sh`                                                     | Sets it up in steps, and takes it away       |
| `prompt.txt`                                                   | What Mike gives to Claude Code on Boris      |
| `lib/service.py`, `plan.py`, `github.py`                       | The service                                  |
| `lib/helper.py`, `vms.py`, `lxd.py`, `image.py`, `firewall.sh` | What runs as root                            |
| `image/`                                                       | What goes into the image for jobs            |
| `tests/`                                                       | `python3 -m unittest discover runners/tests` |

It needs Python 3.9 and nothing that has to be installed. `tests` use a stand-in for GitHub. What needs root, LXD or a real network isn't in them, and hasn't run as a whole yet.
