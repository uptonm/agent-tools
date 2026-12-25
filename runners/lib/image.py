"""Makes the image that jobs start from, as root. Every week, and by hand.

Fresh Ubuntu, then build.sh, then a try from inside whether anything at home can
be reached. Only an image that passes takes the old one's place. So a week when
something is down changes nothing.
"""

import json
import pathlib
import socket
import subprocess
import sys
import threading
import time

import config
import names
from lxd import LXD, LXDError
from vms import IMAGE, OWN_ADDRESS, PROJECT, Machines, Refused

FILES = pathlib.Path("/usr/local/lib/runners/image")
UBUNTU = {
    "type": "image",
    "image_type": "virtual-machine",
    "mode": "pull",
    "protocol": "simplestreams",
    "server": "https://cloud-images.ubuntu.com/releases/",
    "alias": "24.04",
}
PORTS = (22, 53, 80, 443, 8443)
NEIGHBOURS = 20


def say(text):
    print(text, flush=True)


def places_at_home():
    """This machine's addresses, and the router with some of the others at home."""

    def ip(*words):
        done = subprocess.run(["ip", "-j", "-4", *words], capture_output=True, check=True)
        return json.loads(done.stdout or b"[]")

    own = [
        entry["local"]
        for card in ip("addr")
        for entry in card.get("addr_info", [])
        if not entry["local"].startswith("127.")
    ]
    routers = [route["gateway"] for route in ip("route", "show", "default") if "gateway" in route]
    neighbours = [
        entry["dst"]
        for entry in ip("neigh")
        if not str(entry.get("dev", "")).startswith("runner") and "lladdr" in entry
    ]
    outside = OWN_ADDRESS.read_text(encoding="ascii").split()
    return own, routers + outside + neighbours[:NEIGHBOURS]


def false_senders():
    """How many packets were dropped because they had somebody else's address."""
    command = ["nft", "-j", "list", "counter", "inet", "runners", "false_sender"]
    done = subprocess.run(command, capture_output=True, check=True)
    found = json.loads(done.stdout)["nftables"]
    return next(each["counter"]["packets"] for each in found if "counter" in each)


def ways_in(machines, name):
    """Tries it all from inside. An open port here proves that a try can succeed."""
    door = socket.create_server(("0.0.0.0", 0))
    threading.Thread(target=_let_in, args=(door,), daemon=True).start()
    open_port = door.getsockname()[1]
    own, others = places_at_home()
    for host in own:
        socket.create_connection((host, open_port), timeout=5).close()
    targets = [f"{host}:{port}" for host in own for port in (open_port, *PORTS)]
    targets += [f"{host}:{port}" for host in others for port in PORTS]
    script = "/opt/runner/check-inside.py"
    command = f"{script} {' '.join(targets)} > /run/check.txt 2>&1"
    before = false_senders()
    code = machines.run(name, ["sh", "-c", command], wait=300)
    door.close()
    said = machines.read(name, "/run/check.txt").decode(errors="replace").strip()
    if false_senders() <= before:
        said += "\ncan send with somebody else's address"
    return said.strip() or ("" if code == 0 else f"the try ended with {code}")


def _let_in(door):
    while True:
        try:
            door.accept()[0].close()
        except OSError:
            return


def create_when_free(machines, name, source, hours=5):
    until = time.monotonic() + hours * 3600
    while True:
        try:
            return machines.create(name, source, ephemeral=False)
        except Refused as error:
            if "no room" not in str(error) or time.monotonic() > until:
                raise
        time.sleep(15)


def install_inside(machines, name, hours=1.5):
    """Runs build.sh as a service of the inside, and asks now and then if it's done.

    A fresh Ubuntu may restart LXD's agent while it sets itself up. That ends every
    command that hangs on the agent, and build.sh mustn't be one of them.
    """
    command = "bash /root/build.sh > /root/build.log 2>&1; echo $? > /root/build.code"
    until = time.monotonic() + hours * 3600
    started, code = False, ""
    while not code:
        if time.monotonic() > until:
            raise Refused("build.sh isn't done in time")
        try:
            if not started:
                # A second try can't start it twice: there's one service of a name.
                machines.run(name, ["systemd-run", "--unit=build-image", "sh", "-c", command])
                started = True
            code = machines.read(name, "/root/build.code").decode().strip()
        except LXDError:
            time.sleep(5)  # It isn't done, or the agent is just away.
    if code != "0":
        log = machines.read(name, "/root/build.log").decode(errors="replace")
        say("\n".join(log.splitlines()[-40:]))
        raise Refused(f"build.sh ended with {code}")


def build(machines, lxd, name):
    say("Fetching a fresh Ubuntu")
    # On its own, because no job's machine can start while another one is made.
    fetched = lxd.ask("POST", "/1.0/images", {"source": UBUNTU}, wait=3600)["fingerprint"]
    create_when_free(machines, name, {"type": "image", "fingerprint": fetched})
    machines.wait_until_up(name, 900)
    for file in sorted(FILES.iterdir()):
        machines.put(name, f"/root/{file.name}", file.read_bytes(), "0755")
    say("Installing what jobs need")
    install_inside(machines, name)
    machines.power_off(name)
    say("Saving it as an image")
    made = lxd.ask(
        "POST",
        "/1.0/images",
        {
            "source": {"type": "instance", "name": name},
            "properties": {"made": str(int(time.time())), "description": "For jobs"},
        },
        wait=3600,
    )
    return made["fingerprint"]


def use(lxd, fingerprint):
    try:
        lxd.ask("PUT", f"/1.0/images/aliases/{IMAGE}", {"target": fingerprint})
    except LXDError as error:
        if error.status != 404:
            raise
        lxd.ask("POST", "/1.0/images/aliases", {"name": IMAGE, "target": fingerprint})


def sweep(lxd, machines):
    """Takes away what an earlier try left, and every image that nobody uses."""
    for machine in machines.list():
        if names.computer_of(machine["name"]) == "image":
            machines.remove(machine["name"])
    for image in lxd.ask("GET", "/1.0/images?recursion=1"):
        if IMAGE not in {alias["name"] for alias in image["aliases"]}:
            lxd.ask("DELETE", f"/1.0/images/{image['fingerprint']}")


def main():
    settings = config.read()
    lxd = LXD(PROJECT)
    machines = Machines(settings, lxd)
    if settings.slots < 1:
        raise Refused("memory_gb is too small for even one machine")
    sweep(lxd, machines)
    try:
        builder = names.make("image")
        fingerprint = build(machines, lxd, builder)
        machines.remove(builder)
        say("Trying to get out of it, to this machine and to others at home")
        tried = names.make("image")
        create_when_free(machines, tried, {"type": "image", "fingerprint": fingerprint})
        machines.wait_until_up(tried)
        found = ways_in(machines, tried)
        if found:
            raise Refused(f"it isn't used, because a machine made from it:\n{found}")
        use(lxd, fingerprint)
        say("Jobs start from the new image now. From inside, nothing at home answers.")
    finally:
        sweep(lxd, machines)


if __name__ == "__main__":
    try:
        main()
    except (Refused, LXDError, config.ConfigError) as error:
        sys.exit(f"No new image: {error}")
