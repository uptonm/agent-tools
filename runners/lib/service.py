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
        self._no_job_came = []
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
        self._remember_unknown(now, machines, places, complete)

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
        )
        self._carry_out(decided, settings, problems)

        waiting = sorted(made for place in places.values() for made in place.waiting)
        taken = len(set(machines) | set(starting))
        if waiting and now - _time(waiting[0]) > WAITS_TOO_LONG:
            what = "though there's room" if taken < seen["slots"] else "because all are busy"
            problems.append(f"A job has waited for more than half an hour, {what}")
        self._no_job_came = [at for at in self._no_job_came if now - at < 3600]
        if len(self._no_job_came) >= 5:
            problems.append("Machines start, and no job comes: often in the last hour")
        return {
            "at": int(now),
            "problems": problems,
            "repos": sorted(served),
            "waiting": len(waiting),
            "machines": sorted(machines),
            "slots": seen["slots"],
            "image_made": made,
        }

    def _remember_unknown(self, now, machines, places, complete):
        known = {runner["name"] for place in places.values() for runner in place.runners}
        for name in list(self._unknown_since):
            if name not in machines or name in known:
                del self._unknown_since[name]
        if complete:
            for name in set(machines) - known:
                self._unknown_since.setdefault(name, now)

    def _look_at_github(self, settings, problems):
        """What waits and what's there, by place. And which repos are served."""
        organization = settings.organization
        places, served, complete = {}, [], True
        for one in filter(None, (organization, *settings.repos)):
            try:
                why = self._github.why_not(one)
                if why:
                    problems.append(f"{one} {why}. Nothing of it runs here")
                    if one == (organization or one):
                        runners = self._github.runners(one, settings.label)
                        places[one] = planning.Place([], runners, refused=True)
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
            if organization and (organization not in places or places[organization].refused):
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
                    self._no_job_came.append(self._now())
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
