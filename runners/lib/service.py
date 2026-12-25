"""Asks GitHub every few seconds what waits, and has machines started for it.

Runs as the user `runners`, who has the app's key and no other rights. Machines
come and go through the door to root: see helper.py.
"""

import calendar
import json
import os
import pathlib
import socket
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.request

import config
import names
import plan as planning
from github import GitHub, GitHubError

APP = pathlib.Path("/var/lib/runners/app.json")
KEY = "/var/lib/runners/app.key"
DOOR = "/run/runners-helper.sock"
STATUS = pathlib.Path("/run/runners/status.json")

EVERY = 10
IMAGE_TOO_OLD = 10 * 24 * 3600
WAITS_TOO_LONG = 30 * 60


class HelperError(Exception):
    pass


def ask_helper(request, timeout=60, door=DOOR):
    try:
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as asking:
            asking.settimeout(timeout)
            asking.connect(door)
            asking.sendall(json.dumps(request).encode() + b"\n")
            with asking.makefile("rb") as answers:
                answer = json.loads(answers.readline())
    except (OSError, ValueError) as error:
        raise HelperError(f"the helper doesn't answer: {error}") from None
    if "error" in answer:
        raise HelperError(answer["error"])
    return answer


def say(text):
    print(text, flush=True)


class Service:
    def __init__(self, github, helper=ask_helper, read=config.read, now=time.time):
        self._github = github
        self._helper = helper
        self._read = read
        self._now = now
        self._starting = {}
        self._stopping = set()
        self._unknown_since = {}
        self._up_since = {}
        # Place to how many looks in a row said that it may not run here.
        self._refusals = {}
        # Place to when machines were stopped there because no job came.
        self._no_job_came = {}
        self._cant_stop = {}
        self._let_into, self._let_into_at = [], 0
        self._failed = None
        self._told = None
        self._kuma_at = 0
        self._lock = threading.Lock()

    def turn(self):
        """One look at everything. Returns what's going on, for people to read."""
        settings = self._read()
        if settings.organization != self._github.organization:
            raise config.ConfigError(
                "The app was made for another `organization` than the one in runners.conf"
            )
        seen = self._helper({"do": "look"})
        problems = list(seen["problems"])
        machines = {each["name"]: each["status"] for each in seen["machines"]}
        places, served, complete = self._look_at_github(settings, problems)
        now = self._now()
        self._remember(now, machines, places, complete)
        waiting = sorted(made for place in places.values() for made in place.waiting)
        self._hold_back(now, places, problems)
        problems += self._cant_stop.values()
        problems += self._let_into_more(now, settings, places)

        made = seen["image_made"]
        slots = seen["slots"]
        if made is None:
            problems.append("There's no image to start jobs from yet")
            slots = 0
        elif now - made > IMAGE_TOO_OLD:
            days = int((now - made) // 86400)
            problems.append(f"The image for jobs is {days} days old: its weekly build fails")
        if self._failed:
            why, until = self._failed
            problems.append(why)
            if now < until:
                slots = 0

        with self._lock:
            starting = dict(self._starting)
        decided = planning.make(
            now,
            settings.name,
            slots,
            settings.job_hours * 3600,
            places,
            machines,
            starting,
            self._unknown_since,
            self._up_since,
        )
        self._carry_out(decided, settings, problems)

        taken = len(set(machines) | set(starting))
        if waiting and now - _time(waiting[0]) > WAITS_TOO_LONG:
            what = "though there's room" if taken < seen["slots"] else "because all are busy"
            problems.append(f"A job has waited for more than half an hour, {what}")
        return {
            "at": int(now),
            "problems": problems,
            "repos": sorted(served),
            "waiting": len(waiting),
            "machines": sorted(machines),
            "slots": seen["slots"],
            "image_made": made,
        }

    def _remember(self, now, machines, places, complete):
        known = {runner["name"] for place in places.values() for runner in place.runners}
        unknown = set(machines) - known if complete else ()
        self._unknown_since = {name: self._unknown_since.get(name, now) for name in unknown}
        for name in set(self._cant_stop) - set(machines):
            del self._cant_stop[name]
        for name, up in list(self._up_since.items()):
            if now - up > 24 * 3600:
                del self._up_since[name]

    def _hold_back(self, now, places, problems):
        """Where machines start again and again and no job comes, it takes a break."""
        for name, place in places.items():
            times = [at for at in self._no_job_came.get(name, ()) if now - at < 3600]
            self._no_job_came[name] = times
            if len(times) >= 5:
                problems.append(f"{name}: machines start, and no job comes")
                if now - times[-1] < 900:
                    place.waiting = []

    def _let_into_more(self, now, settings, places):
        """Repos that the app is let into without need. The key could change them too."""
        place = settings.organization or settings.repos[0]
        if place in places and now - self._let_into_at > 3600:
            try:
                self._let_into = self._github.let_into(place)
                self._let_into_at = now
            except GitHubError as error:
                return [str(error)]
        listed = {repo.lower() for repo in settings.repos}
        more = [repo for repo in self._let_into if repo.lower() not in listed]
        return [f"The app on GitHub is let into {', '.join(more)} without need"] if more else []

    def _look_at_github(self, settings, problems):
        """What waits and what's there, by place. And which repos are served."""
        organization = settings.organization
        places, served, complete = {}, [], True
        for one in filter(None, (organization, *settings.repos)):
            try:
                why = self._github.why_not(one)
                self._refusals[one] = self._refusals.get(one, 0) + 1 if why else 0
                if why:
                    problems.append(f"{one} {why}. Nothing of it runs here")
                    if one == (organization or one):
                        # Nothing new starts at once. What runs ends when it's sure.
                        runners = self._github.runners(one, settings.label)
                        sure = self._refusals[one] >= 3
                        places[one] = planning.Place([], runners, refused=sure)
                elif one == organization:
                    places[one] = planning.Place([], self._github.runners(one, settings.label))
                else:
                    waiting = self._github.waiting_jobs(one, settings.label)
                    if organization:
                        places[organization].waiting += waiting
                    else:
                        runners = self._github.runners(one, settings.label)
                        places[one] = planning.Place(waiting, runners)
                    served.append(one)
            except GitHubError as error:
                complete = False
                if error.status == 404:
                    problems.append(f"The app on GitHub isn't let into {one}")
                else:
                    problems.append(f"{one}: {error}")
            if organization and (organization not in places or self._refusals[organization]):
                break  # Without it, there's nothing to do for its repos.
        return places, served, complete

    def _carry_out(self, decided, settings, problems):
        for place, runner_id, name in decided.remove:
            try:
                self._github.remove_runner(place, runner_id)
                say(f"{name}: taken off GitHub, because its machine is gone")
            except GitHubError as error:
                problems.append(str(error))
        for name, place, runner_id, why in decided.stop:
            if name not in self._stopping:
                if why == planning.NO_JOB:
                    self._no_job_came.setdefault(place, []).append(self._now())
                self._stopping.add(name)
                self._in_background(self._stop, name, place, runner_id, why)
        for place in decided.start:
            name = names.make(settings.name, self._now())
            with self._lock:
                self._starting[name] = place
            self._in_background(self._start, name, place, settings.label)

    @staticmethod
    def _in_background(what, *values):
        threading.Thread(target=what, args=values, daemon=True).start()

    def _stop(self, name, place, runner_id, why):
        try:
            # GitHub decides whether it's idle. If it just got a job, it stays.
            if runner_id and not self._github.remove_runner(place, runner_id):
                return
            self._helper({"do": "stop", "name": name}, timeout=300)
            say(f"{name}: stopped, because {why}")
        except (GitHubError, HelperError) as error:
            say(f"{name}: can't be stopped: {error}")
            self._cant_stop[name] = f"{name} can't be stopped: {error}"
        finally:
            self._stopping.discard(name)

    def _start(self, name, place, label):
        runner_id = None
        try:
            # Once more, right before: it may have become public since.
            if self._github.why_not(place):
                return
            runner_id, jit = self._github.make_runner(place, name, label)
            self._helper({"do": "start", "name": name, "jit": jit}, timeout=2400)
            self._failed = None
            self._up_since[name] = self._now()
            say(f"{name}: started for {place}")
        except (GitHubError, HelperError) as error:
            say(f"{name}: didn't start for {place}: {error}")
            self._failed = (f"A machine didn't start: {error}", self._now() + 60)
            if runner_id:
                self._take_back(place, runner_id)
        finally:
            with self._lock:
                self._starting.pop(name, None)

    def _take_back(self, place, runner_id):
        try:
            self._github.remove_runner(place, runner_id)
        except GitHubError as error:
            say(f"A runner is left on GitHub: {error}")

    def tell(self, status, address):
        """Writes it down for `runners`, and tells Uptime Kuma once a minute."""
        problems = status["problems"]
        if problems != self._told:
            say("Wrong: " + "; ".join(problems) if problems else "All right")
            self._told = problems
        new = STATUS.with_suffix(".new")
        new.write_text(json.dumps(status), encoding="utf-8")
        new.chmod(0o644)
        os.replace(new, STATUS)
        if address and self._now() - self._kuma_at >= 55:
            self._kuma_at = self._now()
            said = {
                "status": "down" if problems else "up",
                "msg": "; ".join(problems)[:300] or "OK",
            }
            try:
                query = urllib.parse.urlencode(said)
                urllib.request.urlopen(f"{address}?{query}", timeout=10).close()
            except (OSError, ValueError):
                say("Uptime Kuma can't be reached")


def _time(text):
    return calendar.timegm(time.strptime(text, "%Y-%m-%dT%H:%M:%SZ"))


def main():
    while not APP.exists():
        say("There's no app on GitHub yet: see setup.sh app")
        time.sleep(60)
    app = json.loads(APP.read_text(encoding="utf-8"))
    service = Service(GitHub(app["client_id"], KEY, app["organization"]))
    address = ""
    while True:
        try:
            address = config.read().uptime_kuma
            status = service.turn()
        except (config.ConfigError, HelperError) as error:
            status = {"at": int(time.time()), "problems": [str(error)]}
        except Exception as error:
            # One odd answer mustn't end the service, with what it has started.
            traceback.print_exc()
            problem = f"The service broke off a look: {type(error).__name__}"
            status = {"at": int(time.time()), "problems": [problem]}
        service.tell(status, address)
        time.sleep(EVERY)


if __name__ == "__main__":
    sys.exit(main())
