"""`runners`: says how the runners on this machine are doing."""

import json
import sys
import time

STATUS = "/run/runners/status.json"


def lines(status, now):
    age = int(now - status["at"])
    problems = list(status["problems"])
    if age > 120:
        problems.insert(0, f"The service hasn't looked for {age // 60} minutes")
    yield "Wrong:" if problems else "All right."
    yield from (f"  - {problem}" for problem in problems)
    if "slots" in status:
        yield f"Machines: {len(status['machines'])} of {status['slots']}"
        yield from (f"  {name}" for name in status["machines"])
        yield f"Jobs that wait: {status['waiting']}"
        yield f"Repos: {', '.join(status['repos']) or 'none'}"
        if status["image_made"]:
            days = (now - status["image_made"]) / 86400
            yield f"The image is {days:.0f} days old"


def main():
    try:
        with open(STATUS, encoding="utf-8") as file:
            status = json.load(file)
    except (OSError, ValueError):
        print("Wrong: the service doesn't run. See: systemctl status runners")
        return 1
    print("\n".join(lines(status, time.time())))
    return 1 if status["problems"] or time.time() - status["at"] > 120 else 0


if __name__ == "__main__":
    sys.exit(main())
