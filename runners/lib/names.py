"""The name of a runner and of its machine: boris-676b7c1a-9f3e.

The middle is the time it was made. So everybody who sees the name knows how
old it is, also another computer that only sees it on GitHub.
"""

import re
import secrets
import time

PATTERN = re.compile(r"([a-z][a-z0-9]{0,15})-([0-9a-f]{8})-([0-9a-f]{4})")


def make(computer, now=None):
    made = int(time.time() if now is None else now)
    return f"{computer}-{made:08x}-{secrets.token_hex(2)}"


def computer_of(name):
    match = PATTERN.fullmatch(name)
    return match.group(1) if match else None


def age_of(name, now):
    match = PATTERN.fullmatch(name)
    return now - int(match.group(2), 16) if match else None
