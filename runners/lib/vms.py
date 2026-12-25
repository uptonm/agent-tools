"""The virtual machines, as root. Everything about them is decided here.

Nothing in here takes a setting from whoever asks: they only name a machine.
"""

import fcntl
import pathlib
import re
import secrets
import subprocess
import time
from contextlib import contextmanager

import names
from lxd import LXD, LXDError

PROJECT = "runners"
POOL = "runners"
IMAGE = "job"
LOCK = "/run/runners-root/lock"
FIREWALL = "/usr/local/lib/runners/firewall.sh"
OWN_ADDRESS = pathlib.Path("/run/runners-root/own-address")
FIREWALL_SAYS = pathlib.Path("/run/runners-root/wrong")
SLOT = "user.runners-slot"
# setup.sh only takes away what has this.
MARK = "Made by runners/setup.sh"


class Refused(Exception):
    pass


@contextmanager
def one_at_a_time():
    with open(LOCK, "w", encoding="ascii") as file:
        fcntl.flock(file, fcntl.LOCK_EX)
        yield


class Machines:
    def __init__(self, config, lxd=None, firewall=FIREWALL):
        self._config = config
        self._lxd = lxd or LXD(PROJECT)
        self._firewall = firewall

    def list(self):
        found = self._lxd.ask("GET", "/1.0/instances?recursion=1")
        return [
            {
                "name": each["name"],
                "status": each["status"],
                "slot": int(each["config"].get(SLOT, -1)),
            }
            for each in found
        ]

    def image_made(self):
        """When the image for jobs was made, or None if there's none."""
        try:
            alias = self._lxd.ask("GET", f"/1.0/images/aliases/{IMAGE}")
            image = self._lxd.ask("GET", f"/1.0/images/{alias['target']}")
        except LXDError as error:
            if error.status == 404:
                return None
            raise
        return int(image["properties"].get("made", 0))

    def close_off(self):
        """Puts the rules in again before each start. Without them, nothing starts."""
        done = subprocess.run([self._firewall, "once"], capture_output=True, text=True)
        if done.returncode != 0:
            why = done.stderr.strip()[-200:] or "it doesn't say why"
            raise Refused(f"the firewall isn't whole, so nothing starts: {why}")

    def problems(self):
        """What's wrong on this side, also while jobs still run."""
        found = []
        command = ["systemctl", "is-active", "--quiet", "runners-firewall.service"]
        if subprocess.run(command, capture_output=True).returncode != 0:
            found.append("The service that keeps the firewall's rules in doesn't run")
        try:
            said = FIREWALL_SAYS.read_text(encoding="utf-8", errors="replace").strip()
            old = time.time() - OWN_ADDRESS.stat().st_mtime > 3600
        except OSError:
            said, old = "it didn't say anything yet", False
        if said:
            found.append(f"The firewall isn't whole: {said[-200:]}")
        if old:
            found.append("Home's own address on the internet couldn't be asked for an hour")
        space = self._lxd.ask("GET", f"/1.0/storage-pools/{POOL}/resources", project="")
        used, total = space["space"]["used"], space["space"]["total"]
        if used > 0.85 * total:
            found.append(f"The disk for runners is {100 * used // total}% full")
        return found

    def _networks(self, used):
        """Takes away networks whose machine is gone. Returns the numbers still taken."""
        taken = set(used)
        for network in self._lxd.ask("GET", "/1.0/networks?recursion=1", project="default"):
            match = re.fullmatch(r"runner(\d{1,3})", network["name"])
            if not match or int(match[1]) in used:
                continue
            try:
                if network["description"] != MARK:
                    raise LXDError(0, "it isn't ours")
                self._lxd.ask("DELETE", f"/1.0/networks/{match[0]}", project="default")
            except LXDError:
                taken.add(int(match[1]))
        return taken

    def _network(self, slot):
        """A new network for this one machine. Nobody else is ever on it."""
        config = {
            "ipv4.address": f"10.214.{slot}.1/24",
            "ipv4.nat": "true",
            "ipv6.address": "none",
            # It gives out an address and nothing else. Machines ask public DNS servers.
            "dns.mode": "none",
        }
        name = f"runner{slot}"
        body = {"name": name, "type": "bridge", "config": config, "description": MARK}
        self._lxd.ask("POST", "/1.0/networks", body, project="default")
        return name

    def _config_of(self, slot):
        config = {
            "boot.autostart": "false",
            "limits.cpu": str(self._config.job_cpus),
            "limits.memory": f"{int(self._config.job_memory_gb * 1024)}MiB",
            # The inside has nothing to ask LXD for, and LXD nothing to ask it.
            "security.devlxd": "false",
            SLOT: str(slot),
        }
        about = self._lxd.ask("GET", "/1.0", project="")
        if "qemu_metrics" in about["api_extensions"]:
            config["security.agent.metrics"] = "false"
        return config

    def create(self, name, source, ephemeral=True):
        """Makes a machine and starts it, if there's still room for one."""
        self.close_off()
        with one_at_a_time():
            there = self.list()
            used = {machine["slot"] for machine in there}
            if len(there) >= self._config.slots:
                raise Refused("there's no room for another machine")
            # Any number, so that an old one's leftover traffic finds nobody.
            taken = self._networks(used)
            slot = secrets.choice([number for number in range(256) if number not in taken])
            network = self._network(slot)
            body = {
                "name": name,
                "type": "virtual-machine",
                "ephemeral": ephemeral,
                "profiles": [],
                "source": source,
                "config": self._config_of(slot),
                "devices": {
                    "root": {
                        "type": "disk",
                        "path": "/",
                        "pool": POOL,
                        "size": f"{self._config.job_disk_gb}GiB",
                    },
                    "eth0": {"type": "nic", "name": "eth0", "network": network},
                },
            }
            self._lxd.ask("POST", "/1.0/instances", body, wait=600)
        self._state(name, "start")

    def _state(self, name, action, force=False, wait=300):
        body = {"action": action, "force": force, "timeout": wait}
        self._lxd.ask("PUT", f"/1.0/instances/{name}/state", body, wait=wait)

    def run(self, name, command, wait=60):
        """Runs a command inside, and returns its exit code."""
        body = {"command": command, "interactive": False, "wait-for-websocket": False}
        done = self._lxd.ask("POST", f"/1.0/instances/{name}/exec", body, wait=wait)
        return done["return"]

    def wait_until_up(self, name, seconds=300):
        until = time.monotonic() + seconds
        while True:
            try:
                if self.run(name, ["true"]) == 0:
                    return
            except LXDError as error:
                if time.monotonic() > until:
                    raise Refused(f"{name} doesn't come up: {error}") from None
            time.sleep(1)

    def put(self, name, path, content, mode="0600"):
        headers = {
            "Content-Type": "application/octet-stream",
            "X-LXD-type": "file",
            "X-LXD-uid": "0",
            "X-LXD-gid": "0",
            "X-LXD-mode": mode,
            "X-LXD-write": "overwrite",
        }
        status, raw = self._lxd.raw(
            "POST", f"/1.0/instances/{name}/files?path={path}", content, headers
        )
        LXD._checked(status, raw)

    def read(self, name, path):
        """Only for machines that never had a job in them."""
        status, raw = self._lxd.raw("GET", f"/1.0/instances/{name}/files?path={path}")
        if status != 200:
            raise LXDError(status, f"{path} can't be read")
        return raw

    def start_job(self, name, jit):
        """From here on, the inside belongs to the job. Nothing asks it anything."""
        self.create(name, {"type": "image", "alias": IMAGE})
        try:
            self.wait_until_up(name)
            self.put(name, "/run/runner-jit", jit.encode())
            if self.run(name, ["systemctl", "start", "--no-block", "runner-job"]) != 0:
                raise Refused("the runner doesn't start")
        except (LXDError, Refused):
            self.remove(name)
            raise

    def power_off(self, name):
        self._state(name, "stop", wait=120)

    def remove(self, name):
        for _ in range(3):
            try:
                self._state(name, "stop", force=True, wait=60)
            except LXDError:
                pass  # It's off already, or gone.
            try:
                self._lxd.ask("DELETE", f"/1.0/instances/{name}")
            except LXDError as error:
                if error.status == 404:
                    return
            time.sleep(1)
        self._lxd.ask("GET", f"/1.0/instances/{name}")
        raise Refused(f"{name} can't be removed")


def check_name(name):
    if not isinstance(name, str) or not names.PATTERN.fullmatch(name):
        raise Refused("that isn't the name of a runner")
    return name


def check_jit(jit):
    if not isinstance(jit, str) or not re.fullmatch(r"[A-Za-z0-9+/=]{100,60000}", jit):
        raise Refused("that isn't a runner's configuration")
    return jit
