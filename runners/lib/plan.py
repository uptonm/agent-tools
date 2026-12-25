"""Decides what to start and what to stop, from what's there now.

It remembers nothing. GitHub's list of runners and the list of machines say
everything, so after a crash or a restart it goes on from what it finds. A
second computer with the same label sees the same list on GitHub, and starts
nothing for a job that the first one has started a machine for.
"""

from dataclasses import dataclass, field

import names

# How long a new runner has until it takes a job. After that, nobody needs it.
PATIENCE = 240
NO_JOB = "no job came"

# How long GitHub has to go on saying that it doesn't know a machine's runner.
# A machine whose job is done switches off by itself, so this is only for one
# that hangs. And one odd answer from GitHub mustn't end a job.
UNKNOWN = 600


@dataclass
class Place:
    """What GitHub says about one place that runners belong to.

    That's a repo, or the organization with all of its repos.
    """

    waiting: list = field(default_factory=list)
    runners: list = field(default_factory=list)
    # It's public now, or has another name: what runs for it is stopped.
    refused: bool = False


@dataclass
class Plan:
    start: list = field(default_factory=list)
    # (machine, place or None, runner's id or None, why)
    stop: list = field(default_factory=list)
    # (place, runner's id, name)
    remove: list = field(default_factory=list)


def make(
    now, computer, slots, oldest, places, machines, starting, unknown_since, up_since
):
    """`machines`: name to status. `starting`: names that are on their way.

    `unknown_since`: since when GitHub hasn't known a machine's runner.
    `up_since`: when a machine was up, if that's known. Otherwise its name counts.
    """
    plan = Plan()
    known = {}
    for place, seen in places.items():
        for runner in seen.runners:
            known[runner["name"]] = (place, runner)

    for name, status in machines.items():
        age = names.age_of(name, now)
        place, runner = known.get(name, (None, None))
        runner_id = runner["id"] if runner else None
        # The machine that builds the image isn't a runner, and only takes room.
        if names.computer_of(name) != computer or name in starting:
            continue
        if status == "Stopped":
            plan.stop.append((name, place, runner_id, "it's off"))
        elif age > oldest:
            plan.stop.append((name, None, None, "it's too old"))
        elif runner and places[place].refused:
            plan.stop.append((name, None, None, f"{place} may not run here any more"))
        elif runner is None and now - unknown_since.get(name, now) > UNKNOWN:
            plan.stop.append((name, None, None, "its job is done"))
        elif runner and not runner["busy"] and now - up_since.get(name, now - age) > PATIENCE:
            plan.stop.append((name, place, runner_id, NO_JOB))

    stopping = {name for name, *_ in plan.stop}
    wanted = []
    for place, seen in places.items():
        ready = 0
        for runner in seen.runners:
            name, age = runner["name"], names.age_of(runner["name"], now)
            if age is None or runner["busy"] or name in stopping:
                continue
            if name in starting or now - up_since.get(name, now - age) <= PATIENCE:
                ready += 1
            elif names.computer_of(name) == computer and name not in machines:
                plan.remove.append((place, runner["id"], name))
        # GitHub may not show a runner yet that's on its way.
        shown = {runner["name"] for runner in seen.runners}
        ready += sum(1 for name, its in starting.items() if its == place and name not in shown)
        wanted += [(made, place) for made in seen.waiting[ready:]]

    taken = len(set(machines) | set(starting))
    free = max(0, slots - taken)
    plan.start = [place for _, place in sorted(wanted)[:free]]
    return plan
