"""GitHub, as the app: what waits, a runner for one job, and taking it away.

Runners belong to a place. On a personal account that's a repo, "owner/name".
In an organization it's the organization itself, "name", for all of its repos.
"""

import base64
import json
import re
import subprocess
import time
import urllib.error
import urllib.request

API = "https://api.github.com"

READ = {"actions": "read", "metadata": "read"}


class GitHubError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A repo that moved is a repo to look at, and not one to follow."""

    def redirect_request(self, *_):
        return None


def _quiet_until(error):
    """Until when GitHub doesn't want to be asked again, if that's what it says."""
    now, later = time.time(), error.headers.get("Retry-After") or ""
    if later.isdigit():
        return now + min(int(later), 3600)
    reset = error.headers.get("X-RateLimit-Reset") or ""
    if error.headers.get("X-RateLimit-Remaining") == "0" and reset.isdigit():
        return min(int(reset) + 1, now + 3600)
    return now + 60 if error.code == 429 else 0


def _path(place):
    return f"/repos/{place}" if "/" in place else f"/orgs/{place}"


class GitHub:
    def __init__(self, client_id, key_path, organization="", api=API):
        self.organization = organization
        self._client_id = client_id
        self._key_path = key_path
        self._api = api
        self._open = urllib.request.build_opener(_NoRedirect).open
        self._quiet_until = 0
        self._tokens = {}
        self._seen = {}

    def _signed(self):
        """Says for ten minutes that we're the app. openssl reads the key itself."""

        def part(value):
            raw = json.dumps(value).encode() if isinstance(value, dict) else value
            return base64.urlsafe_b64encode(raw).rstrip(b"=")

        now = int(time.time())
        claims = {"iat": now - 60, "exp": now + 540, "iss": self._client_id}
        text = part({"alg": "RS256", "typ": "JWT"}) + b"." + part(claims)
        signed = subprocess.run(
            ["openssl", "dgst", "-sha256", "-sign", self._key_path],
            input=text,
            capture_output=True,
        )
        if signed.returncode != 0:
            raise GitHubError(0, "the app's key can't be read")
        return (text + b"." + part(signed.stdout)).decode()

    def _send(self, method, path, token, body=None, etag=None):
        if time.time() < self._quiet_until:
            raise GitHubError(429, "GitHub wants to be asked less, so this waits for a while")
        headers = {
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "User-Agent": "home-runners",
            "X-GitHub-Api-Version": "2026-03-10",
        }
        if etag:
            headers["If-None-Match"] = etag
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(
            self._api + path, data=data, headers=headers, method=method
        )
        try:
            with self._open(request, timeout=20) as answer:
                raw = answer.read()
                return answer.status, answer.headers, json.loads(raw) if raw else None
        except urllib.error.HTTPError as error:
            with error:
                if error.code == 304:
                    return 304, error.headers, None
                if error.code in (403, 429):
                    self._quiet_until = _quiet_until(error)
                try:
                    said = json.loads(error.read()).get("message", "")
                except (ValueError, AttributeError, OSError):
                    said = ""
            said = re.sub(r"[^\x20-\x7e]", " ", str(said))[:200]
            what = f"GitHub said {error.code} to {method} {path}: {said}"
            raise GitHubError(error.code, what) from None
        except (OSError, ValueError) as error:
            raise GitHubError(0, f"GitHub can't be reached: {error}") from None

    def _rights(self, place):
        """What a token for this place may do, and nothing more."""
        if "/" not in place:
            return {"permissions": {"organization_self_hosted_runners": "write"}}
        rights = READ if self.organization else {**READ, "administration": "write"}
        return {"repositories": [place.split("/")[1]], "permissions": rights}

    def _token(self, place):
        """A token for this one place, with only what's needed. It lasts an hour."""
        token, until = self._tokens.get(place, (None, 0))
        if time.time() < until:
            return token
        token = self._new_token(place, self._rights(place))
        self._tokens[place] = (token, time.time() + 50 * 60)
        return token

    def _new_token(self, place, rights):
        signed = self._signed()
        _, _, found = self._send("GET", f"{_path(place)}/installation", signed)
        if found["repository_selection"] != "selected":
            what = "the app is let into all repos. On GitHub, choose only the ones that it needs"
            raise GitHubError(0, what)
        path = f"/app/installations/{found['id']}/access_tokens"
        return self._send("POST", path, signed, rights)[2]["token"]

    def let_into(self, place):
        """Every repo that the app is let into, seen from one of its places."""
        token = self._new_token(place, {"permissions": {"metadata": "read"}})
        path = "/installation/repositories?per_page=100"
        return [repo["full_name"] for repo in self._send("GET", path, token)[2]["repositories"]]

    def _ask(self, method, place, path, body=None):
        try:
            return self._send(method, _path(place) + path, self._token(place), body)
        except GitHubError as error:
            if error.status == 401:
                self._tokens.pop(place, None)
            raise

    def _get(self, place, path):
        """What hasn't changed since the last time doesn't count against the limit."""
        etag, before = self._seen.get((place, path), (None, None))
        try:
            status, headers, found = self._send(
                "GET", _path(place) + path, self._token(place), etag=etag
            )
        except GitHubError as error:
            self._seen.pop((place, path), None)
            if error.status == 401:
                self._tokens.pop(place, None)
            raise
        if status == 304:
            return before
        self._seen[(place, path)] = (headers.get("ETag"), found)
        return found

    def _all(self, place, path, key):
        found = []
        for page in range(1, 11):
            joint = "&" if "?" in path else "?"
            part = self._get(place, f"{path}{joint}per_page=100&page={page}")[key]
            found += part
            if len(part) < 100:
                break
        return found

    def _group(self, organization):
        """The group that new runners of the organization go into."""
        groups = self._all(organization, "/actions/runner-groups", "runner_groups")
        for group in groups:
            if group.get("default") is True:
                return group
        raise GitHubError(0, "the organization shows no group for runners")

    def why_not(self, place):
        """Why this place may not run here, or None. Only a clear "private" counts."""
        if "/" not in place:
            # GitHub itself keeps public repos away from the runners, if this is off.
            if self._group(place).get("allows_public_repositories") is not False:
                return "lets public repos use its runners, and only private ones may"
            return None
        found = self._get(place, "")
        if found.get("full_name", "").lower() != place.lower():
            return "has another name now"
        if found.get("private") is not True or found.get("visibility") != "private":
            return "is public, and only private repos may run here"
        if found.get("archived"):
            return "is archived"
        return None

    def waiting_jobs(self, repo, label):
        """When each job was made that waits for a machine of ours."""
        waiting = []
        runs = {}
        for status in ("queued", "in_progress"):
            for run in self._all(repo, f"/actions/runs?status={status}", "workflow_runs"):
                runs[run["id"]] = run
        for run in runs:
            jobs = self._all(repo, f"/actions/runs/{run}/jobs?filter=latest", "jobs")
            waiting += [
                job["created_at"]
                for job in jobs
                if job["status"] == "queued" and set(job["labels"]) == {label}
            ]
        self._forget_runs(repo, runs)
        return sorted(waiting)

    def _forget_runs(self, repo, runs):
        for kept_repo, path in list(self._seen):
            match = re.match(r"/actions/runs/(\d+)/", path)
            if kept_repo == repo and match and int(match.group(1)) not in runs:
                del self._seen[(kept_repo, path)]

    def runners(self, place, label):
        return [
            {"id": each["id"], "name": each["name"], "busy": bool(each["busy"])}
            for each in self._all(place, "/actions/runners", "runners")
            if label in {given["name"] for given in each["labels"]}
        ]

    def make_runner(self, place, name, label):
        """Returns what a machine needs to take one job. It works only once."""
        body = {
            "name": name,
            "runner_group_id": 1 if "/" in place else self._group(place)["id"],
            "labels": [label],
            "work_folder": "_work",
        }
        _, _, made = self._ask(
            "POST", place, "/actions/runners/generate-jitconfig", body
        )
        return made["runner"]["id"], made["encoded_jit_config"]

    def remove_runner(self, place, runner_id):
        """False: it has a job, so it stays."""
        try:
            self._ask("DELETE", place, f"/actions/runners/{int(runner_id)}")
        except GitHubError as error:
            if error.status == 422:
                return False
            if error.status != 404:
                raise
        return True
