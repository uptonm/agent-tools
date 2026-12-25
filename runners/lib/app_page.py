"""A page for a few minutes, on which Mike makes the app on GitHub.

GitHub makes the key and gives this program a code for it. The program swaps
the code for the key, straight from GitHub to this machine. So the key is never
in a browser, in a chat or on a phone. It ends by itself, done or not.
"""

import hmac
import html
import http.server
import json
import os
import pathlib
import secrets
import sys
import threading
import urllib.parse
import urllib.request

import config

GITHUB = "https://github.com"
API = "https://api.github.com"
FOLDER = pathlib.Path("/var/lib/runners")
MINUTES = 30

PAGE = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Runners</title>
<style>body{{font:18px/1.5 system-ui;max-width:32em;margin:3em auto;padding:0 1em}}
button,a.go{{font:inherit;padding:.6em 1em;border-radius:.5em;border:0;
background:#1f6feb;color:#fff;text-decoration:none;display:inline-block}}</style>
<h1>{title}</h1>{body}</html>"""


def manifest(settings, back):
    """Everything about the app. GitHub shows it before it's made."""
    rights = {"actions": "read", "metadata": "read"}
    if settings.organization:
        rights["organization_self_hosted_runners"] = "write"
    else:
        rights["administration"] = "write"
    return {
        "name": f"{settings.name.capitalize()} runners {secrets.token_hex(2)}",
        "url": GITHUB,
        "description": "Starts a fresh machine at home for each job of a private repo.",
        "public": False,
        "redirect_url": back,
        # Nothing is ever sent to it: it's off.
        "hook_attributes": {"url": "https://example.com/", "active": False},
        "default_permissions": rights,
        "default_events": [],
    }


def save(made, organization, folder=FOLDER):
    """The key first, and readable for this user only from its first byte."""

    def write(name, text):
        new = folder / f"{name}.new"
        new.unlink(missing_ok=True)
        with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o400), "w") as file:
            file.write(text)
        os.replace(new, folder / name)

    write("app.key", made["pem"])
    about = {key: made[key] for key in ("client_id", "id", "slug")}
    about["organization"] = organization
    write("app.json", json.dumps(about))


def swap(code, api=API):
    address = f"{api}/app-manifests/{urllib.parse.quote(code, safe='')}/conversions"
    request = urllib.request.Request(
        address,
        data=b"",
        headers={"Accept": "application/vnd.github+json", "User-Agent": "home-runners"},
    )
    with urllib.request.urlopen(request, timeout=30) as answer:
        return json.loads(answer.read())


def handler(settings, address, path, state, folder=FOLDER, api=API, done=None):
    account = f"organizations/{settings.organization}/" if settings.organization else ""
    repos = ", ".join(repo.split("/")[1] for repo in settings.repos)

    class Page(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            where = urllib.parse.urlsplit(self.path)
            if where.path == path:
                return self._first()
            if where.path == f"{path}/made":
                return self._made(urllib.parse.parse_qs(where.query))
            return self._show(404, "Not here", "")

        def _first(self):
            text = json.dumps(manifest(settings, f"http://{address}{path}/made"))
            self._show(
                200,
                "1 of 2: make the app",
                f"""<p>GitHub shows a name on the next page. Leave it, and press the
green button. The key goes straight to this computer.</p>
<form method="post" action="{GITHUB}/{account}settings/apps/new?state={state}">
<input type="hidden" name="manifest" value="{html.escape(text, quote=True)}">
<button>Go to GitHub</button></form>""",
            )

        def _made(self, query):
            given = query.get("state", [""])[0]
            code = query.get("code", [""])[0]
            if not hmac.compare_digest(given.encode(), state.encode()) or not code:
                return self._show(400, "That isn't from here", "<p>Start again.</p>")
            try:
                made = swap(code, api)
                if made["owner"]["login"].lower() != settings.owner.lower():
                    raise ValueError("it's somebody else's app")
                save(made, settings.organization, folder)
            except (OSError, ValueError, KeyError, TypeError):
                return self._show(
                    502,
                    "That didn't work",
                    f"""<p>First delete the app that was just made. On GitHub, in the settings
of <b>{settings.owner}</b>: Developer settings, GitHub Apps, the app, Advanced.</p>
<p><a class="go" href="{path}">Then start again</a></p>""",
                )
            link = f"{GITHUB}/apps/{urllib.parse.quote(made['slug'])}/installations/new"
            self._show(
                200,
                "2 of 2: choose the repos",
                f"""<p>The key is saved. Now choose <b>Only select repositories</b>, and
pick <b>{repos}</b>.</p><p><a class="go" href="{link}">Choose on GitHub</a></p>""",
            )
            if done:
                done()

        def _show(self, status, title, body):
            raw = PAGE.format(title=title, body=body).encode()
            self.send_response(status)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Referrer-Policy", "no-referrer")
            self.end_headers()
            self.wfile.write(raw)

        def log_message(self, *_):
            """The address has GitHub's code in it, so it's in no log."""

    return Page


def main():
    host, port = sys.argv[1], int(sys.argv[2])
    settings = config.read()
    if (FOLDER / "app.key").exists():
        sys.exit("There's a key already. To make a new one, take the old one away first.")
    path, state = f"/{secrets.token_urlsafe(12)}", secrets.token_urlsafe(24)
    address = f"{host}:{port}"
    ended = threading.Event()
    page = handler(settings, address, path, state, done=ended.set)
    server = http.server.ThreadingHTTPServer((host, port), page)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    where = pathlib.Path("/run/runners-app/address")
    where.write_text(f"http://{address}{path}\n", encoding="ascii")
    if not ended.wait(MINUTES * 60):
        sys.exit("Nobody finished it in time")
    server.shutdown()


if __name__ == "__main__":
    main()
