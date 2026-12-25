"""python3 -m unittest discover runners/tests. Needs openssl, and no network."""

import contextlib
import io
import json
import pathlib
import re
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from unittest import mock

HERE = pathlib.Path(__file__).resolve().parent
sys.path[:0] = [str(HERE.parent / "lib"), str(HERE)]
sys.dont_write_bytecode = True

import app_page
import config
import helper
import image
import names
import plan
import service
import status
import vms
from fake_github import FakeGitHub
from github import GitHub, GitHubError
from lxd import LXDError

NOW = 1_800_000_000
LABEL = "home-linux-x64"
A, B = "uptonm/a", "uptonm/b"


def name(age, computer="boris"):
    return names.make(computer, NOW - age)


def runner(its_name, busy=False, runner_id=1):
    return {"id": runner_id, "name": its_name, "busy": busy}


def decide(repos, machines=(), slots=4, starting=None, unknown=0, up=None):
    machines = machines if isinstance(machines, dict) else dict.fromkeys(machines, "Running")
    since = {name: NOW - unknown for name in machines}
    return plan.make(NOW, "boris", slots, 3600, repos, machines, starting or {}, since, up or {})


class Settings(unittest.TestCase):
    def read(self, change=lambda text: text):
        text = change((HERE.parent / "runners.conf").read_text())
        with tempfile.NamedTemporaryFile("w", suffix=".conf") as file:
            file.write(text)
            file.flush()
            return config.read(file.name)

    def test_the_file_as_it_comes(self):
        settings = self.read()
        self.assertEqual(settings.repos, ("uptonm/agent-tools",))
        self.assertEqual(settings.slots, 2)

    def test_a_repo_is_one_line(self):
        settings = self.read(lambda text: text + "uptonm/plate\n")
        self.assertEqual(settings.repos[-1], "uptonm/plate")

    def test_one_number_decides_how_many(self):
        for memory, slots in ((4, 0), (4.5, 1), (9, 2), (40, 8), (70, 15)):
            change = lambda text: re.sub(r"\nmemory_gb = .*", f"\nmemory_gb = {memory}", text)
            self.assertEqual(self.read(change).slots, slots)

    def test_odd_settings_are_errors(self):
        for before, after in (
            ("memory_gb = 9", "memory_gb = lots"),
            ("memory_gb = 9", "memory_gb = -1"),
            ("memory_gb = 9", "memory_gb = nan"),
            ("name = boris", "name = bo ris"),
            ("name = boris", "name = image"),
            ("uptonm/agent-tools", ""),
            ("uptonm/agent-tools", "uptonm/a\nsomebody/b"),
            ("uptonm/agent-tools", "uptonm/../agent-tools/x"),
            ("uptonm/agent-tools", "uptonm/a\nuptonm/A"),
            ("organization =", "organization = mike/upton"),
            ("organization =", "organization = somebody-else"),
            ("[repos]", "[other]"),
            ("uptime_kuma =", "uptime_kuma = file:///etc/passwd"),
        ):
            with self.subTest(after), self.assertRaises(config.ConfigError):
                self.read(lambda text: text.replace(before, after))


class Planning(unittest.TestCase):
    def test_one_machine_for_each_job_until_its_full(self):
        jobs = ["2026-01-01T00:00:01Z", "2026-01-01T00:00:03Z"]
        repos = {A: plan.Place(jobs), B: plan.Place(["2026-01-01T00:00:02Z"])}
        self.assertEqual(decide(repos).start, [A, B, A])
        self.assertEqual(decide(repos, slots=2).start, [A, B])
        self.assertEqual(decide(repos, slots=0).start, [])
        self.assertEqual(decide(repos, machines=[name(5)], slots=2).start, [A])

    def test_a_machine_that_boots_counts_for_a_waiting_job(self):
        booting = name(20)
        repos = {A: plan.Place(["x"], [runner(booting)])}
        self.assertEqual(decide(repos, [booting]).start, [])

    def test_another_computers_machine_counts_too(self):
        repos = {A: plan.Place(["x"], [runner(name(20, "studio"))])}
        self.assertEqual(decide(repos).start, [])
        # But not for ever: that computer may be off.
        repos = {A: plan.Place(["x"], [runner(name(900, "studio"))])}
        self.assertEqual(decide(repos), plan.Plan(start=[A]))

    def test_one_thats_on_its_way_counts_before_github_shows_it(self):
        mine = name(2)
        repos = {A: plan.Place(["x", "y"])}
        self.assertEqual(decide(repos, starting={mine: A}).start, [A])
        repos = {A: plan.Place(["x", "y"], [runner(mine)])}
        self.assertEqual(decide(repos, [mine], starting={mine: A}).start, [A])

    def test_a_busy_one_is_left_alone_until_its_too_old(self):
        busy = name(3000)
        repos = {A: plan.Place([], [runner(busy, busy=True)])}
        self.assertEqual(decide(repos, [busy]).stop, [])
        old = name(4000)
        repos = {A: plan.Place([], [runner(old, busy=True)])}
        self.assertEqual(decide(repos, [old]).stop, [(old, None, None, "it's too old")])

    def test_what_nobody_needs_is_stopped(self):
        idle, done, off = name(300), name(100), name(100)
        repos = {A: plan.Place([], [runner(idle, runner_id=9)])}
        there = {idle: "Running", done: "Running", off: "Stopped"}
        found = decide(repos, there, unknown=plan.UNKNOWN + 1).stop
        self.assertEqual(
            sorted(why for *_, why in found), ["it's off", "its job is done", "no job came"]
        )
        self.assertIn((idle, A, 9, "no job came"), found)

    def test_a_machine_that_github_doesnt_know_stays_for_a_while(self):
        self.assertEqual(decide({}, [name(2000)], unknown=plan.UNKNOWN).stop, [])
        self.assertEqual(len(decide({}, [name(2000)], unknown=plan.UNKNOWN + 1).stop), 1)

    def test_what_runs_for_a_refused_repo_is_stopped(self):
        busy = name(100)
        repos = {A: plan.Place([], [runner(busy, busy=True)], refused=True)}
        self.assertEqual(len(decide(repos, [busy]).stop), 1)

    def test_a_machine_that_isnt_a_runner_only_takes_room(self):
        building = names.make("image", NOW - 900)
        repos = {A: plan.Place(["x", "y"])}
        decided = decide(repos, [building], slots=2)
        self.assertEqual((decided.start, len(decided.stop)), ([A], 0))

    def test_a_machine_that_starts_slowly_is_waited_for(self):
        slow = name(900)
        repos = {A: plan.Place(["x"], [runner(slow)])}
        nothing = plan.Plan()
        self.assertEqual(decide(repos, starting={slow: A}), nothing)
        self.assertEqual(decide(repos, [slow], up={slow: NOW - 30}), nothing)
        self.assertEqual(len(decide(repos, [slow], up={slow: NOW - 300}).stop), 1)

    def test_a_left_over_runner_is_taken_off_github(self):
        gone, theirs = name(500), name(500, "studio")
        repos = {A: plan.Place([], [runner(gone, runner_id=4), runner(theirs)])}
        self.assertEqual(decide(repos).remove, [(A, 4, gone)])


class FakeMachines:
    """The helper's side, without LXD."""

    def __init__(self, github, slots=2):
        self.github = github
        self.slots = slots
        self.there = {}
        self.fails = False
        self.problems = []
        self.image_made = time.time()

    def __call__(self, request, timeout=60):
        if request["do"] == "look":
            there = [{"name": n, "status": "Running", "slot": 0} for n in list(self.there)]
            about = {"image_made": self.image_made, "problems": self.problems}
            return {"machines": there, "slots": self.slots, **about}
        if request["do"] == "start":
            if self.fails:
                raise service.HelperError("no")
            self.there[request["name"]] = request["jit"]
        else:
            if self.fails:
                raise service.HelperError("no")
            self.there.pop(request["name"], None)
        return {}


class Whole(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        cls.key = f"{cls.folder.name}/app.key"
        command = ["openssl", "genrsa", "-out", cls.key, "2048"]
        subprocess.run(command, check=True, capture_output=True)

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def setUp(self):
        self.github = FakeGitHub()
        self.addCleanup(self.github.close)
        self.github.add_repo(A)
        self.machines = FakeMachines(self.github)
        self.repos = (A,)
        self.quiet = io.StringIO()
        silent = contextlib.redirect_stdout(self.quiet)
        silent.__enter__()
        self.addCleanup(silent.__exit__, None, None, None)
        self.organization = ""
        self.serve()

    def serve(self):
        self.hub = GitHub("Iv23fake", self.key, self.organization, self.github.address)
        self.service = service.Service(self.hub, self.machines, self.read)

    def read(self):
        rest = dict(job_memory_gb=4, job_cpus=4, job_disk_gb=30, job_hours=3)
        kuma = {"uptime_kuma": "", "label": LABEL, "repos": self.repos}
        rest["organization"] = self.organization
        return config.Config(name="boris", memory_gb=9, **rest, **kuma)

    def turn(self):
        said = self.service.turn()
        until = time.time() + 10
        while (self.service._starting or self.service._stopping) and time.time() < until:
            time.sleep(0.01)
        return said

    def test_jobs_wait_in_line_and_all_get_a_machine_of_their_own(self):
        jobs = [self.github.add_job(A, LABEL) for _ in range(3)]
        self.turn()
        self.assertEqual(len(self.machines.there), 2)
        for job, its in zip(jobs, list(self.github.runners[A])):
            job["status"], its["busy"] = "in_progress", True
        self.turn()
        self.assertEqual(len(self.machines.there), 2)
        first = self.github.runners[A].pop(0)
        jobs[0]["status"] = "completed"
        del self.machines.there[first["name"]]
        self.turn()
        self.assertEqual(len(self.machines.there), 2)
        self.assertNotIn(first["name"], self.machines.there)

    def test_a_job_for_a_mac_or_for_github_starts_nothing(self):
        for label in ("macos-26", "ubuntu-24.04", "home-mac"):
            self.github.add_job(A, label)
        self.assertEqual(self.turn()["waiting"], 0)
        self.assertEqual(self.machines.there, {})

    def test_a_public_repo_is_refused_and_one_that_becomes_public_stops(self):
        self.github.add_job(A, LABEL)
        self.turn()
        self.assertEqual(len(self.machines.there), 1)
        self.github.repos[A].update(private=False, visibility="public")
        self.github.add_job(A, LABEL, run=2)
        self.github.runners[A][0]["busy"] = True
        for left in (1, 1, 0):
            self.assertIn("is public", self.turn()["problems"][0])
            self.assertEqual(len(self.machines.there), left)

    def test_a_repo_with_no_clear_answer_is_refused(self):
        for odd in ({"private": None}, {"visibility": "internal"}, {"full_name": "x/y"}):
            with self.subTest(odd):
                self.github.add_repo(A)
                self.github.repos[A].update(odd)
                self.assertTrue(self.hub.why_not(A))

    def test_a_token_is_for_one_repo_and_two_rights(self):
        self.hub.why_not(A)
        rights = {"actions": "read", "administration": "write", "metadata": "read"}
        self.assertEqual(self.github.wanted, [{"repositories": ["a"], "permissions": rights}])

    def test_looking_again_costs_nothing(self):
        self.turn()
        self.github.asked.clear()
        self.turn()
        self.assertEqual({status for *_, status in self.github.asked}, {304})

    def test_a_long_run_is_read_to_its_end(self):
        for _ in range(130):
            self.github.add_job(A, LABEL, status="completed")
        self.github.add_job(A, LABEL)
        self.assertEqual(len(self.hub.waiting_jobs(A, LABEL)), 1)

    def test_when_a_machine_doesnt_start_its_runner_is_taken_back(self):
        self.github.add_job(A, LABEL)
        self.machines.fails = True
        self.turn()
        self.assertEqual(self.github.runners[A], [])
        said = self.turn()
        self.assertIn("didn't start", said["problems"][0])
        made = [path for _, path, status in self.github.asked if "jitconfig" in path]
        self.assertEqual(len(made), 1, "it waits a minute before it tries again")

    def test_github_is_down_and_nothing_is_stopped(self):
        self.github.add_job(A, LABEL)
        self.turn()
        self.github.down = 503
        self.service._now = lambda: time.time() + 200
        self.assertIn("503", self.turn()["problems"][0])
        self.assertEqual(len(self.machines.there), 1)

    def a_busy_machine(self):
        """And the time is half an hour later."""
        job = self.github.add_job(A, LABEL)
        self.turn()
        job["status"], self.github.runners[A][0]["busy"] = "in_progress", True
        self.later(1800)

    def later(self, seconds):
        self.service._now = lambda: time.time() + seconds

    def test_an_odd_answer_from_github_ends_no_job(self):
        self.a_busy_machine()
        for odd in (404, 500, 301):
            self.github.down = odd
            self.turn()
        self.github.down = False
        runners = self.github.runners[A][:]
        self.github.runners[A].clear()
        self.turn()
        self.later(1800 + plan.UNKNOWN - 60)
        self.turn()
        self.assertEqual(len(self.machines.there), 1)
        self.github.runners[A].extend(runners)
        self.turn()
        self.github.runners[A].clear()
        self.later(1800 + plan.UNKNOWN + 60)
        self.turn()
        self.assertEqual(len(self.machines.there), 1, "it was seen in between")
        self.later(1800 + 3 * plan.UNKNOWN)
        self.turn()
        self.assertEqual(self.machines.there, {})

    def test_an_app_that_is_let_into_everything_starts_nothing(self):
        self.github.selection = "all"
        self.github.add_job(A, LABEL)
        self.assertIn("choose only", self.turn()["problems"][0])
        self.assertEqual(self.machines.there, {})

    def test_it_says_when_the_app_is_let_into_more_than_it_needs(self):
        self.github.let_into.append("uptonm/other")
        self.assertIn("into uptonm/other without need", self.turn()["problems"][0])
        self.github.let_into.clear()
        self.later(3700)
        self.assertEqual(self.turn()["problems"], [])

    def test_ten_minutes_of_errors_dont_count_as_unknown(self):
        self.a_busy_machine()
        runners = self.github.runners[A][:]
        self.github.runners[A].clear()
        self.turn()
        self.github.down = 502
        self.later(1800 + plan.UNKNOWN)
        self.turn()
        self.github.down = False
        self.later(1800 + 2 * plan.UNKNOWN)
        self.turn()
        self.assertEqual(len(self.machines.there), 1)
        self.github.runners[A].extend(runners)

    def test_a_machine_that_cant_be_stopped_is_a_problem(self):
        self.github.add_job(A, LABEL)
        self.turn()
        self.github.runners[A][0]["busy"] = True
        self.machines.fails = True
        self.later(5 * 3600)
        self.turn()
        self.assertTrue(any("can't be stopped" in why for why in self.turn()["problems"]))

    def test_when_github_wants_to_be_left_alone_it_is(self):
        self.github.down, self.github.headers = 403, {"Retry-After": "120"}
        self.turn()
        self.github.down, asked = False, len(self.github.asked)
        self.assertIn("asked less", self.turn()["problems"][0])
        self.assertEqual(len(self.github.asked), asked)

    def test_what_the_other_side_says_is_passed_on(self):
        self.machines.problems = ["The disk for runners is 90% full"]
        self.assertEqual(self.turn()["problems"], ["The disk for runners is 90% full"])

    def test_a_job_that_nobody_takes_is_noticed(self):
        self.github.add_job(A, LABEL)
        for look in range(12):
            self.later(look * (plan.PATIENCE + 10))
            said = self.turn()
        self.assertTrue(any("no job comes" in problem for problem in said["problems"]))
        made = [path for _, path, _ in self.github.asked if "jitconfig" in path]
        self.assertLess(len(made), 10, "it takes a break")

    def test_an_idle_machine_that_just_got_a_job_stays(self):
        job = self.github.add_job(A, LABEL)
        self.turn()
        job["status"] = "completed"
        self.service._now = lambda: time.time() + plan.PATIENCE + 5
        real = self.hub.remove_runner
        its = self.github.runners[A][0]

        def just_then(*values):
            its["busy"] = True
            return real(*values)

        self.hub.remove_runner = just_then
        self.turn()
        self.assertEqual(len(self.machines.there), 1)

    def test_without_an_image_nothing_starts_and_it_says_so(self):
        self.github.add_job(A, LABEL)
        self.machines.image_made = None
        self.assertIn("no image", self.turn()["problems"][0])
        self.assertEqual(self.machines.there, {})
        self.machines.image_made = time.time() - 11 * 86400
        self.assertIn("11 days old", self.turn()["problems"][0])

    def test_the_key_and_the_configuration_are_in_no_output(self):
        self.github.add_job(A, LABEL)
        self.turn()
        self.machines.fails = True
        self.github.add_job(A, LABEL, run=2)
        self.turn()
        for secret in ("ghs_fake", "QUJDQUJD", "PRIVATE"):
            self.assertNotIn(secret, self.quiet.getvalue())


class WholeInAnOrganization(Whole):
    """The same again, where the runners belong to an organization."""

    def setUp(self):
        super().setUp()
        self.github.add_organization("uptonm")
        # The tests above look at a repo's runners. Here they're all in one place.
        self.github.runners[A] = self.github.runners["uptonm"]
        self.organization = "uptonm"
        self.serve()

    def test_a_token_is_for_one_repo_and_two_rights(self):
        self.github.add_job(A, LABEL)
        self.turn()
        reads = {"actions": "read", "metadata": "read"}
        runs = {"organization_self_hosted_runners": "write"}
        self.assertEqual(
            self.github.wanted,
            [
                {"permissions": runs},
                {"repositories": ["a"], "permissions": reads},
                {"permissions": {"metadata": "read"}},
            ],
        )
        self.assertEqual(self.github.runners[A][0]["runner_group_id"], 3)

    def test_two_repos_share_the_runners(self):
        self.github.add_repo(B)
        self.repos = (A, B)
        self.machines.slots = 5
        self.github.add_job(A, LABEL)
        self.github.add_job(B, LABEL, run=2)
        self.turn()
        self.turn()
        self.assertEqual(len(self.machines.there), 2)

    def test_a_public_repo_is_refused_and_one_that_becomes_public_stops(self):
        self.github.add_repo(B, private=False)
        self.github.add_job(B, LABEL)
        self.repos = (A, B)
        self.assertIn("is public", self.turn()["problems"][0])
        self.assertEqual(self.machines.there, {})

    def test_nothing_starts_if_public_repos_could_use_the_runners(self):
        for odd in (True, None):
            self.github.groups["uptonm"][1]["allows_public_repositories"] = odd
            self.github.add_job(A, LABEL)
            self.assertIn("lets public repos", self.turn()["problems"][0])
            self.assertEqual(self.machines.there, {})

    def test_an_app_for_somebody_else_is_an_error(self):
        self.organization = ""
        with self.assertRaises(config.ConfigError):
            self.service.turn()


class Door(unittest.TestCase):
    """What the service may ask root for."""

    class Machines:
        def __init__(self):
            self.done = []

        def start_job(self, its_name, jit):
            self.done.append(("start", its_name))

        def remove(self, its_name):
            self.done.append(("stop", its_name))

    def ask(self, request):
        machines = self.Machines()
        settings = Whole.read(type("S", (), {"repos": (A,), "organization": ""}))
        try:
            helper.answer(request, settings, machines)
        except vms.Refused:
            self.assertEqual(machines.done, [])
            return "refused"
        return machines.done

    def test_only_its_own_runners_and_only_three_words(self):
        good, jit = name(1), "QUJD" * 40
        self.assertEqual(self.ask({"do": "stop", "name": good}), [("stop", good)])
        start = {"do": "start", "name": good, "jit": jit}
        self.assertEqual(self.ask(start), [("start", good)])
        for request in (
            {"do": "stop", "name": "t3"},
            {"do": "stop", "name": names.make("image")},
            {"do": "stop", "name": f"{good}/../t3"},
            {"do": "stop", "name": f"{good}\n"},
            {"do": "stop", "name": f"{good}?project=default"},
            {"do": "stop", "name": [good]},
            {"do": "stop"},
            {"do": "delete", "name": good},
            {"do": "start", "name": good},
            {"do": "start", "name": good, "jit": "$(id)" * 40},
            {"do": "start", "name": good, "jit": jit + "\n"},
            {"do": "start", "name": good, "jit": {"a": 1}},
            [],
            "look",
        ):
            with self.subTest(str(request)[:80]):
                self.assertEqual(self.ask(request), "refused")


class FakeLXD:
    """As much of it as a machine's start needs."""

    def __init__(self, machines=(), networks=()):
        self.machines, self.networks, self.made = list(machines), dict(networks), []

    def ask(self, method, path, body=None, project=None, wait=300):
        if method == "GET" and path.startswith("/1.0/instances"):
            slots = enumerate(self.machines)
            return [
                {"name": f"m{n}", "status": "Running", "config": {vms.SLOT: str(slot)}}
                for n, slot in slots
            ]
        if method == "GET" and path.startswith("/1.0/networks"):
            return [{"name": n, "description": about} for n, about in self.networks.items()]
        if method == "DELETE" and path.startswith("/1.0/networks/"):
            del self.networks[path.split("/")[-1]]
        if method == "POST" and path == "/1.0/networks":
            self.networks[body["name"]] = body["description"]
        if method == "POST" and path == "/1.0/instances":
            self.made.append(body)
        return {"api_extensions": ["qemu_metrics"]} if path == "/1.0" else None


class Starting(unittest.TestCase):
    """What a machine looks like when root makes one."""

    def start(self, lxd, firewall="/bin/true"):
        rest = dict(repos=(A,), organization="")
        settings = Whole.read(type("S", (), rest))
        with tempfile.NamedTemporaryFile() as lock, mock.patch.object(vms, "LOCK", lock.name):
            vms.Machines(settings, lxd, firewall).create(name(1), {"alias": vms.IMAGE})

    def test_its_network_is_new_and_old_ones_go(self):
        others = {"lxdbr0": "", "runner7": vms.MARK, "runner8": "somebody's", "runner9": vms.MARK}
        lxd = FakeLXD(machines=[9], networks=others)
        self.start(lxd)
        made = lxd.made[0]
        its = made["devices"]["eth0"]["network"]
        self.assertNotIn(its, ("runner8", "runner9"))
        self.assertEqual(set(lxd.networks), {"lxdbr0", "runner8", "runner9", its})
        self.assertEqual(made["config"]["security.devlxd"], "false")
        self.assertEqual(made["config"]["security.agent.metrics"], "false")
        self.assertIs(made["ephemeral"], True)

    def test_nothing_starts_when_its_full_or_when_the_firewall_isnt_whole(self):
        for lxd, firewall in ((FakeLXD([1, 2]), "/bin/true"), (FakeLXD(), "/bin/false")):
            with self.assertRaises(vms.Refused):
                self.start(lxd, firewall)
            self.assertEqual((lxd.made, lxd.networks), ([], {}))


class MakingTheImage(unittest.TestCase):
    """build.sh runs on while LXD's agent inside goes away and comes back."""

    class Inside:
        def __init__(self, code):
            self.answers = [LXDError(500, "away"), None, LXDError(404, "not yet"), code]
            self.started = 0

        def _next(self):
            answer = self.answers.pop(0)
            if isinstance(answer, LXDError):
                raise answer
            return answer

        def run(self, its_name, command):
            self._next()
            self.started += 1
            return 0

        def read(self, its_name, path):
            return b"the log" if path.endswith("log") else self._next()

    def install(self, code):
        inside, said = self.Inside(code), io.StringIO()
        with mock.patch("time.sleep"), contextlib.redirect_stdout(said):
            try:
                image.install_inside(inside, "builder")
            except vms.Refused as error:
                print(error)
        self.assertEqual(inside.started, 1)
        return said.getvalue()

    def test_it_outlives_a_lost_agent(self):
        self.assertEqual(self.install(b"0\n"), "")

    def test_an_error_inside_is_shown(self):
        self.assertEqual(self.install(b"100\n"), "the log\nbuild.sh ended with 100\n")


class MakingTheApp(unittest.TestCase):
    organization = ""
    action = "https://github.com/settings/apps/new?state=state"
    right = "administration"

    def setUp(self):
        self.github = FakeGitHub()
        self.addCleanup(self.github.close)
        made = {"id": 1, "slug": "boris-runners", "client_id": "Iv23", "pem": "THE KEY"}
        made["owner"] = {"login": "UptonM"}
        self.github.codes["good"] = {**made, "client_secret": "s", "webhook_secret": None}
        self.github.codes["theirs"] = {**made, "owner": {"login": "somebody"}}
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.path = pathlib.Path(self.folder.name)
        settings = Whole.read(self)
        page = app_page.handler(
            settings, "10.0.0.1:8765", "/secret", "state", self.path, self.github.address
        )
        server = app_page.http.server.ThreadingHTTPServer(("127.0.0.1", 0), page)
        threading.Thread(target=server.serve_forever, args=(0.01,), daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        self.address = f"http://127.0.0.1:{server.server_port}"

    repos = (A, B)

    def get(self, path):
        try:
            with urllib.request.urlopen(self.address + path) as answer:
                return answer.status, answer.read().decode()
        except urllib.error.HTTPError as error:
            return error.code, error.read().decode()

    def test_the_way_from_the_button_to_the_key(self):
        status_code, text = self.get("/secret")
        self.assertEqual(status_code, 200)
        form = re.search(r'name="manifest" value="([^"]*)"', text)[1]
        sent = json.loads(app_page.html.unescape(form))
        rights = {self.right: "write", "actions": "read", "metadata": "read"}
        self.assertEqual(sent["default_permissions"], rights)
        self.assertIn(f'action="{self.action}"', text)
        self.assertIs(sent["public"], False)
        self.assertIs(sent["hook_attributes"]["active"], False)
        self.assertEqual(sent["redirect_url"], "http://10.0.0.1:8765/secret/made")
        status_code, text = self.get("/secret/made?code=good&state=state")
        self.assertEqual(status_code, 200)
        self.assertIn("/apps/boris-runners/installations/new", text)
        self.assertNotIn("THE KEY", text)
        key = self.path / "app.key"
        self.assertEqual((key.read_text(), key.stat().st_mode & 0o777), ("THE KEY", 0o400))
        about = json.loads((self.path / "app.json").read_text())
        self.assertEqual((about["client_id"], about["organization"]), ("Iv23", self.organization))
        self.assertIn("<b>a, b</b>", text)

    def test_nobody_else_gets_in(self):
        for path, expected in (
            ("/", 404),
            ("/made?code=good&state=state", 404),
            ("/secret/made?code=good&state=wrong", 400),
            ("/secret/made?state=state", 400),
            ("/secret/made?code=bad&state=state", 502),
            ("/secret/made?code=theirs&state=state", 502),
            ("/secret/made?code=..%2F..%2Fuser&state=state", 502),
        ):
            with self.subTest(path):
                self.assertEqual(self.get(path)[0], expected)
        self.assertEqual(list(self.path.iterdir()), [])
        self.assertEqual(list(self.path.iterdir()), [])


class Telling(unittest.TestCase):
    def test_it_says_when_the_service_stands_still(self):
        said = {"at": NOW, "problems": []}
        self.assertEqual(next(status.lines(said, NOW + 20)), "All right.")
        self.assertIn("5 minutes", " ".join(status.lines(said, NOW + 300)))

    def test_the_time_of_a_job_is_read_as_utc(self):
        self.assertEqual(service._time("1970-01-02T00:00:00Z"), 86400)


class Rules(unittest.TestCase):
    """The rules as text. That they work is tried in a machine: see README.md."""

    def test_every_network_at_home_is_in_there(self):
        text = (HERE.parent / "lib" / "firewall.sh").read_text()
        for network in (
            *("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10"),
            *("169.254.0.0/16", "127.0.0.0/8", "224.0.0.0/3"),
        ):
            self.assertIn(network, text)

    def test_shell_scripts_are_whole(self):
        for file in ("setup.sh", "lib/firewall.sh", "image/build.sh", "image/start-job.sh"):
            subprocess.run(["bash", "-n", str(HERE.parent / file)], check=True)



class MakingTheAppForAnOrganization(MakingTheApp):
    organization = "uptonm"
    action = "https://github.com/organizations/uptonm/settings/apps/new?state=state"
    right = "organization_self_hosted_runners"


if __name__ == "__main__":
    unittest.main()
