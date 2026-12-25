"""GitHub, as far as the runners use it. Its answers have the real ones' form."""

import json
import re
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class FakeGitHub:
    def __init__(self):
        self.repos = {}
        self.jobs = {}
        self.runners = {}
        self.groups = {}
        self.wanted = []
        self.asked = []
        self.down = False
        self.codes = {}
        self.selection = "selected"
        self.let_into = []
        self.headers = {}
        self._next = 100
        fake = self

        class Handler(BaseHTTPRequestHandler):
            def _answer(self):
                size = int(self.headers.get("Content-Length") or 0)
                raw = self.rfile.read(size)
                body = json.loads(raw) if raw else None
                status, said = fake.answer(self.command, self.path, body, self.headers)
                etag = f'"{hash(json.dumps(said))}"'
                if status == 200 and self.headers.get("If-None-Match") == etag:
                    status, said = 304, None
                fake.asked.append((self.command, self.path, status))
                out = b"" if said is None else json.dumps(said).encode()
                self.send_response(status)
                self.send_header("ETag", etag)
                for key, value in fake.headers.items():
                    self.send_header(key, value)
                self.send_header("Content-Length", str(len(out)))
                self.end_headers()
                self.wfile.write(out)

            do_GET = do_POST = do_DELETE = _answer

            def log_message(self, *_):
                pass

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.address = f"http://127.0.0.1:{self._server.server_port}"
        threading.Thread(target=self._server.serve_forever, args=(0.01,), daemon=True).start()

    def close(self):
        self._server.shutdown()
        self._server.server_close()

    def add_repo(self, name, private=True):
        self.repos[name] = {
            "full_name": name,
            "private": private,
            "visibility": "private" if private else "public",
            "archived": False,
        }
        self.jobs[name] = []
        self.runners[name] = []

    def add_organization(self, name):
        self.groups[name] = [
            {"id": 5, "name": "Other", "default": False, "allows_public_repositories": True},
            {"id": 3, "name": "Default", "default": True, "allows_public_repositories": False},
        ]
        self.runners[name] = []

    def add_job(self, repo, label, made="2026-12-25T00:00:00Z", run=1, status="queued"):
        self._next += 1
        job = {
            "id": self._next,
            "run_id": run,
            "status": status,
            "labels": [label],
            "created_at": made,
        }
        self.jobs[repo].append(job)
        return job

    def answer(self, method, path, body, headers):
        if self.down:
            return self.down, {"message": "Unavailable"}
        path, _, query = path.partition("?")
        page = int((re.search(r"\bpage=(\d+)", query) or [0, 1])[1])
        cut = slice((page - 1) * 100, page * 100)
        made = re.fullmatch(r"/app-manifests/([^/]+)/conversions", path)
        if made and method == "POST":
            found = self.codes.pop(made[1], None)
            return (201, found) if found else (404, {"message": "Not Found"})
        if not headers.get("Authorization", "").startswith("Bearer "):
            return 401, {"message": "Requires authentication"}
        token = re.fullmatch(r"/app/installations/(\d+)/access_tokens", path)
        if token:
            self.wanted.append(body)
            return 201, {"token": "ghs_fake"}
        if path == "/installation/repositories":
            found = [{"full_name": repo} for repo in (*self.repos, *self.let_into)]
            return 200, {"total_count": len(found), "repositories": found}
        organization = re.fullmatch(r"/orgs/([^/]+)(/.*)", path)
        match = organization or re.fullmatch(r"/repos/([^/]+/[^/]+)(/.*)?", path)
        if not match or match[1] not in {**self.repos, **self.groups}:
            return 404, {"message": "Not Found"}
        repo, rest = match[1], match[2] or ""
        if rest == "/installation":
            return 200, {"id": 7, "repository_selection": self.selection}
        if rest == "/actions/runner-groups" and organization:
            found = self.groups[repo]
            return 200, {"total_count": len(found), "runner_groups": found[cut]}
        if not organization and self.groups and rest.startswith("/actions/runners"):
            return 403, {"message": "Resource not accessible by integration"}
        if rest == "":
            return 200, self.repos[repo]
        if rest == "/actions/runs":
            status = re.search(r"status=(\w+)", query)[1]
            by_run = {}
            for job in self.jobs[repo]:
                by_run.setdefault(job["run_id"], []).append(job["status"])
            runs = [
                {"id": run}
                for run, all_of_it in by_run.items()
                if status == ("queued" if set(all_of_it) == {"queued"} else "in_progress")
                and set(all_of_it) != {"completed"}
            ]
            return 200, {"total_count": len(runs), "workflow_runs": runs[cut]}
        jobs = re.fullmatch(r"/actions/runs/(\d+)/jobs", rest)
        if jobs:
            found = [job for job in self.jobs[repo] if job["run_id"] == int(jobs[1])]
            return 200, {"total_count": len(found), "jobs": found[cut]}
        if rest == "/actions/runners":
            found = self.runners[repo]
            return 200, {"total_count": len(found), "runners": found[cut]}
        if rest == "/actions/runners/generate-jitconfig":
            self._next += 1
            runner = {
                "id": self._next,
                "name": body["name"],
                "busy": False,
                "status": "offline",
                "labels": [{"name": label} for label in body["labels"]],
                "runner_group_id": body["runner_group_id"],
            }
            self.runners[repo].append(runner)
            return 201, {"runner": runner, "encoded_jit_config": "QUJD" * 40}
        gone = re.fullmatch(r"/actions/runners/(\d+)", rest)
        if gone and method == "DELETE":
            for runner in self.runners[repo]:
                if runner["id"] == int(gone[1]):
                    if runner["busy"]:
                        return 422, {"message": "Runner is currently running a job"}
                    self.runners[repo].remove(runner)
                    return 204, None
            return 404, {"message": "Not Found"}
        return 404, {"message": "Not Found"}
