"""GitHub, as the app: what waits, a runner for one job, and taking it away."""

import base64
import json
import re
import subprocess
import time
import urllib.error
import urllib.request

API = "https://api.github.com"


class GitHubError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A repo that moved is a repo to look at, and not one to follow."""

    def redirect_request(self, *_):
        return None


class GitHub:
    def __init__(self, client_id, key_path, api=API):
        self._client_id = client_id
        self._key_path = key_path
        self._api = api
        self._open = urllib.request.build_opener(_NoRedirect).open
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
                try:
                    said = json.loads(error.read()).get("message", "")
                except (ValueError, AttributeError, OSError):
                    said = ""
            said = re.sub(r"[^\x20-\x7e]", " ", str(said))[:200]
            what = f"GitHub said {error.code} to {method} {path}: {said}"
            raise GitHubError(error.code, what) from None
        except (OSError, ValueError) as error:
            raise GitHubError(0, f"GitHub can't be reached: {error}") from None

    def _token(self, repo):
        """A token for this one repo, with only what's needed. It lasts an hour."""
        token, until = self._tokens.get(repo, (None, 0))
        if time.time() < until:
            return token
        signed = self._signed()
        _, _, found = self._send("GET", f"/repos/{repo}/installation", signed)
        _, _, made = self._send(
            "POST",
            f"/app/installations/{found['id']}/access_tokens",
            signed,
            {
                "repositories": [repo.split("/")[1]],
                "permissions": {
                    "actions": "read",
                    "administration": "write",
                    "metadata": "read",
                },
            },
        )
        self._tokens[repo] = (made["token"], time.time() + 50 * 60)
        return made["token"]

    def _ask(self, method, repo, path, body=None):
        try:
            return self._send(method, f"/repos/{repo}{path}", self._token(repo), body)
        except GitHubError as error:
            if error.status == 401:
                self._tokens.pop(repo, None)
            raise

    def _get(self, repo, path):
        """What hasn't changed since the last time doesn't count against the limit."""
        etag, before = self._seen.get((repo, path), (None, None))
        try:
            status, headers, found = self._send(
                "GET", f"/repos/{repo}{path}", self._token(repo), etag=etag
            )
        except GitHubError as error:
            self._seen.pop((repo, path), None)
            if error.status == 401:
                self._tokens.pop(repo, None)
            raise
        if status == 304:
            return before
        self._seen[(repo, path)] = (headers.get("ETag"), found)
        return found

    def _all(self, repo, path, key):
        found = []
        for page in range(1, 11):
            joint = "&" if "?" in path else "?"
            part = self._get(repo, f"{path}{joint}per_page=100&page={page}")[key]
            found += part
            if len(part) < 100:
                break
        return found

    def why_not(self, repo):
        """Why this repo may not run here, or None. Only a clear "private" counts."""
        found = self._get(repo, "")
        if found.get("full_name", "").lower() != repo.lower():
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

    def runners(self, repo, label):
        return [
            {"id": each["id"], "name": each["name"], "busy": bool(each["busy"])}
            for each in self._all(repo, "/actions/runners", "runners")
            if label in {given["name"] for given in each["labels"]}
        ]

    def make_runner(self, repo, name, label):
        """Returns what a machine needs to take one job. It works only once."""
        body = {
            "name": name,
            "runner_group_id": 1,
            "labels": [label],
            "work_folder": "_work",
        }
        _, _, made = self._ask(
            "POST", repo, "/actions/runners/generate-jitconfig", body
        )
        return made["runner"]["id"], made["encoded_jit_config"]

    def remove_runner(self, repo, runner_id):
        """False: it has a job, so it stays."""
        try:
            self._ask("DELETE", repo, f"/actions/runners/{int(runner_id)}")
        except GitHubError as error:
            if error.status == 422:
                return False
            if error.status != 404:
                raise
        return True
