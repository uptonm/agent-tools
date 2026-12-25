"""Reads runners.conf. Whatever is odd in it is an error, and nothing is guessed."""

import configparser
import re
from dataclasses import dataclass

PATH = "/etc/runners/runners.conf"

# What a virtual machine takes on top of the memory that it sees itself.
OVERHEAD_GB = 0.5

# Each machine has a network of its own, and there are addresses for this many.
MOST_MACHINES = 32


class ConfigError(Exception):
    pass


@dataclass(frozen=True)
class Config:
    name: str
    organization: str
    memory_gb: float
    job_memory_gb: float
    job_cpus: int
    job_disk_gb: int
    job_hours: float
    label: str
    uptime_kuma: str
    repos: tuple

    @property
    def owner(self):
        """Whose repos they are: one app is only for one owner."""
        return self.organization or self.repos[0].split("/")[0]

    @property
    def slots(self):
        """How many machines may exist at the same time."""
        fit = int(self.memory_gb // (self.job_memory_gb + OVERHEAD_GB))
        return min(fit, MOST_MACHINES)


def _matching(section, key, pattern):
    value = (section.get(key) or "").strip()
    if not re.fullmatch(pattern, value):
        raise ConfigError(f"{key} can't be {value!r}")
    return value


def _number(section, key, low, high, kind=float):
    try:
        value = kind((section.get(key) or "").strip())
    except ValueError:
        raise ConfigError(f"{key} has to be a number") from None
    if not low <= value <= high:
        raise ConfigError(f"{key} has to be between {low} and {high}")
    return value


def read(path=PATH):
    parser = configparser.ConfigParser(
        allow_no_value=True, delimiters=("=",), interpolation=None
    )
    parser.optionxform = str
    try:
        with open(path, encoding="utf-8") as file:
            parser.read_file(file)
        machine = parser["machine"]
        repos = tuple(parser["repos"])
    except (OSError, KeyError, UnicodeDecodeError, configparser.Error) as error:
        raise ConfigError(f"{path}: {error}") from None
    for repo in repos:
        if not re.fullmatch(r"[A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100}", repo):
            raise ConfigError(f"{repo!r} isn't a repo: write owner/name")
    if not repos:
        raise ConfigError("there's no repo in it")
    if len({repo.split("/")[0].lower() for repo in repos}) > 1:
        raise ConfigError("all repos have to belong to the same owner")
    if len({repo.lower() for repo in repos}) != len(repos):
        raise ConfigError("a repo is in there twice")
    organization = _matching(machine, "organization", r"|[A-Za-z0-9-]{1,39}")
    for repo in repos:
        if organization and repo.split("/")[0].lower() != organization.lower():
            raise ConfigError(f"{repo} doesn't belong to {organization}")
    # The machine that makes the image is called "image".
    return Config(
        name=_matching(machine, "name", r"(?!image$)[a-z][a-z0-9]{0,15}"),
        organization=organization,
        memory_gb=_number(machine, "memory_gb", 0, 1024),
        job_memory_gb=_number(machine, "job_memory_gb", 1, 256),
        job_cpus=_number(machine, "job_cpus", 1, 64, int),
        job_disk_gb=_number(machine, "job_disk_gb", 10, 500, int),
        job_hours=_number(machine, "job_hours", 0.1, 24),
        label=_matching(machine, "label", r"[a-z][a-z0-9-]{2,60}"),
        uptime_kuma=_matching(
            machine, "uptime_kuma", r"|https?://[^\s?#]+/api/push/[A-Za-z0-9]+"
        ),
        repos=repos,
    )
