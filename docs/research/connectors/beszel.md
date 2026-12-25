# Beszel

22 tools today. They use 16 of the 64 calls in the API. Worth adding: **3 tools,** all of them only look. Beszel watches his machines. It's the most useful of the connectors for the home, because runners build things that run there.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 12:** Get overview, List systems, Get system, Get metrics, Get disk health, List containers, Get container, Get container metrics, Get container logs, List alerts, List alert history, List quiet hours.

**Writes, 10,** with the careful words in brackets: Create alert, Update alert (Can silence a warning), Delete alert (Deletes), Create quiet hours (Silences warnings), Delete quiet hours (Deletes), Add system (Changes who gets in), Rename system, Pause system (Silences warnings), Resume system, Delete system (Can't be undone).

The log of a container is there already. The log of a service isn't.

## What the API has beyond that

**How to read it:** "4 of 7" means that our tools use 4 of the 7 calls in that area.

| Area                          | We use  | What it could do                                                                     | Pick                                                                                              |
| ----------------------------- | ------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| **Keys for new machines**     | 0 of 8  | Make a key that lets any machine report in, see and change the keys of machines      | **Never.** It hands out a key                                                                     |
| **Services on a machine**     | 0 of 3  | New: list what runs as a service, see why one failed, read its log                   | **Add.** What runners set up on a machine often runs as one                                       |
| **Updates that wait**         | 0 of 1  | New: which packages of a machine have an update, and which of those are for security | **Add.** Fits security triage: `bun audit` only looks at a repo, and not at the machine           |
| **Machines**                  | 4 of 7  | List, add, rename, pause, delete. Also: what hardware and system each has            | **Have it.** The hardware is missing, and hardly ever changes                                     |
| **Numbers**                   | 2 of 2  | Processor, memory, disk and network over time, for a machine or a container          | **Have it.** Complete                                                                             |
| **Containers**                | 2 of 3  | List, see one, read its log. Also: all settings of one                               | **Have it.** Beszel takes the variables out of the settings, but a key can also be in the command |
| **Disks**                     | 1 of 7  | Health of each disk. Also: read it again now, see groups of disks (ZFS)              | **Only if he uses it.** ZFS is missing. It only matters if a machine has it                       |
| **Alerts and quiet hours**    | 7 of 13 | See, make, change, delete                                                            | **Have it.** Complete                                                                             |
| **Watching addresses**        | 0 of 6  | Check from a machine whether an address answers                                      | **Only if he uses it.** He has Uptime Kuma for that                                               |
| **Where notifications go**    | 0 of 6  | See and change where Beszel sends its alarms, send one to try it                     | **Better not.** Left out on purpose. The address for it is often a key                            |
| **The hub itself, and users** | 0 of 8  | Version, first start, the line for machines, his own user                            | **Better not.** Our tools check that it's Beszel, and nobody needs more                           |

## What I'd add

| Tool                                                     | Column | Careful words | Needs                     |
| -------------------------------------------------------- | ------ | ------------- | ------------------------- |
| List the services of a machine, and which of them failed | Reads  | none          | a newer Beszel, see below |
| Read the log of a service                                | Reads  | none          | the same                  |
| List the updates that wait on a machine                  | Reads  | none          | the same                  |

**Version:** our connector was written for Beszel 0.18. These three were looked up in 0.21.2, from November 12, 2026. The list of services came with 0.16, and the logs and updates with 0.21.0. An older one at his home doesn't have these, and the small program on each machine has to be new enough too.

**What to know:** a log can hold private things or a key, like the log of a container today. `readsShow` has to say that. What sees private things comes after step 5, so only the two lists can come now.

## What would help runners most

Three, because the rest is there.

|     | Tool                                                         | Without it                                                                                         |
| --- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| 1   | **Read the log of a service**                                | Something that a runner set up doesn't start. He signs in on the machine and copies the log for it |
| 2   | **List the services of a machine, and which of them failed** | He hears that something is down and looks on the machine which part it is                          |
| 3   | **List the updates that wait on a machine**                  | He looks on each machine himself, or forgets to                                                    |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran each of the 22 tools in our own tests, against a pretend Beszel, and wrote down every call. Signing in isn't counted.
- **Beszel's side:** its docs have no full list, so a script counted in the source of version 0.21.2: 21 calls of its own, and 43 things that a user may do with its 17 tables, such as "list the machines".
