"""The door between the service and root. systemd starts one for each request.

The service talks to GitHub, and isn't root. This is root, and talks to nobody
but LXD. It knows three words: look, start and stop. A request is one line of
JSON, and so is the answer.
"""

import json
import signal
import sys
import traceback

import config
import names
from lxd import LXDError
from vms import Machines, Refused, check_jit, check_name


def answer(request, settings, machines):
    if not isinstance(request, dict):
        raise Refused("that isn't a request")
    word = request.get("do")
    if word == "look":
        return {
            "machines": machines.list(),
            "slots": settings.slots,
            "image_made": machines.image_made(),
            "problems": machines.problems(),
        }
    name = check_name(request.get("name"))
    if names.computer_of(name) != settings.name:
        raise Refused("that runner isn't from here")
    if word == "start":
        machines.start_job(name, check_jit(request.get("jit")))
        return {}
    if word == "stop":
        machines.remove(name)
        return {}
    raise Refused("I only know look, start and stop")


def main():
    try:
        # Who opens the door and says nothing is sent away.
        signal.alarm(10)
        line = sys.stdin.buffer.readline(100_000)
        signal.alarm(0)
        settings = config.read()
        said = answer(json.loads(line), settings, Machines(settings))
    except (Refused, LXDError, config.ConfigError) as error:
        said = {"error": str(error)[:500]}
    except ValueError:
        said = {"error": "that isn't a request"}
    except Exception as error:
        traceback.print_exc()
        said = {"error": f"the helper broke off: {type(error).__name__}"}
    sys.stdout.write(json.dumps(said) + "\n")


if __name__ == "__main__":
    main()
