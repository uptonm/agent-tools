"""LXD on this machine, through its own socket. Only root gets to that one."""

import http.client
import json
import os
import socket
import urllib.parse

SOCKETS = (
    "/var/snap/lxd/common/lxd/unix.socket",
    "/var/lib/lxd/unix.socket",
)


class LXDError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


class _Connection(http.client.HTTPConnection):
    def __init__(self, path, timeout):
        super().__init__("lxd", timeout=timeout)
        self._path = path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(self._path)


class LXD:
    def __init__(self, project, path=None):
        self._project = project
        self._path = path or next((p for p in SOCKETS if os.path.exists(p)), SOCKETS[0])

    def _send(self, method, path, body, headers, timeout):
        connection = _Connection(self._path, timeout)
        try:
            connection.request(method, path, body=body, headers=headers)
            answer = connection.getresponse()
            return answer.status, answer.read()
        except (OSError, http.client.HTTPException) as error:
            raise LXDError(0, f"LXD can't be reached: {error}") from None
        finally:
            connection.close()

    def raw(self, method, path, body=None, headers=None, project=None, timeout=60):
        """`project` "" is for what belongs to no project."""
        project = self._project if project is None else project
        if project:
            joint = "&" if "?" in path else "?"
            path += f"{joint}project={urllib.parse.quote(project)}"
        return self._send(method, path, body, headers or {}, timeout)

    def ask(self, method, path, body=None, project=None, wait=300):
        """Sends JSON, and waits for what LXD does in the background."""
        data = None if body is None else json.dumps(body).encode()
        headers = {"Content-Type": "application/json"} if data else {}
        status, raw = self.raw(method, path, data, headers, project)
        answer = self._checked(status, raw)
        if answer.get("type") != "async":
            return answer.get("metadata")
        operation = answer["operation"].split("?")[0]
        status, raw = self.raw(
            "GET", f"{operation}/wait?timeout={wait}", project=project, timeout=wait + 30
        )
        done = self._checked(status, raw)["metadata"]
        if done["status_code"] != 200:
            said = done.get("err") or f"it isn't finished after {wait} seconds"
            raise LXDError(done["status_code"], f"LXD: {said}")
        return done.get("metadata")

    @staticmethod
    def _checked(status, raw):
        try:
            answer = json.loads(raw)
        except ValueError:
            raise LXDError(status, f"LXD said {status} without a reason") from None
        if status >= 400 or answer.get("type") == "error":
            raise LXDError(status, f"LXD: {answer.get('error')}")
        return answer
