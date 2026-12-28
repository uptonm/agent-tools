import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

import watch as w


class Disk(unittest.TestCase):
    def test_growth_and_hysteresis(self):
        self.assertEqual(w.warning([(1, 40)], 1801, 35, 100, 0)[2], 1)
        self.assertEqual(w.warning([(1, 40)], 60, 35, 100, 0)[2], 0)
        self.assertEqual(w.warning([(1, 40)], 4000, 35, 100, 0)[2], 0)
        self.assertEqual(w.warning([], 0, 23, 100, 1)[2], 1)
        self.assertEqual(w.warning([], 0, 25, 100, 1)[2], 0)

    def test_retry_then_one_warning_per_level(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(w, "STATE", Path(folder)/"state"), \
                patch.object(w.shutil, "disk_usage") as usage, patch.object(w, "command") as send:
            usage.return_value = (100, 81, 19)
            send.return_value = '{}'
            with self.assertRaises(RuntimeError):
                w.measure(True)
            send.return_value = '{"message":"It worked."}'
            w.measure(True)
            w.measure(True)
            self.assertEqual(send.call_count, 2)
            self.assertIn("worker-disk", send.call_args.args)
            usage.return_value = (100, 92, 8)
            send.return_value = '{"state":"waiting","id":"sample"}'
            w.measure(True)
            w.measure(True)
            self.assertEqual(send.call_count, 3)


class Worker(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name).resolve()
        repo = root / "repo"
        repo.mkdir()
        self.path = root / "t3-abc-123"
        self.enterContext(patch.multiple(w, ROOT=root, REPO=repo, CLI=root/"cli"))
        w.command("git", "init", "-b", "main", repo)
        w.git(repo, "config", "user.email", "test@example.invalid")
        w.git(repo, "config", "user.name", "Test")
        (repo/".gitignore").write_text("node_modules/\n.next/\n")
        w.git(repo, "add", ".")
        w.git(repo, "commit", "-m", "Initial")
        w.git(repo, "worktree", "add", "-b", "tasks/upt-1", self.path)
        w.git(self.path, "commit", "--allow-empty", "-m", "Task")
        w.git(repo, "merge", "--no-ff", "tasks/upt-1", "-m",
              "Merge pull request #8 from uptonm/tasks/upt-1")
        w.git(repo, "update-ref", "refs/remotes/origin/main", "HEAD")
        for item in w.OUTPUTS:
            (self.path/item).mkdir(parents=True)
        self.candidate, = w.candidates()
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.executescript("""
          CREATE TABLE orchestration_v2_projection_threads(thread_id, payload_json);
          CREATE TABLE orchestration_v2_projection_runs(thread_id, ordinal, status, completed_at);
          CREATE TABLE orchestration_v2_projection_runtime_requests(thread_id, resolved_at);
          INSERT INTO orchestration_v2_projection_runs VALUES ('mcp:launch:test', 1, 'completed', 5);
        """)
        data = dict(worktreePath=str(self.path), branch="tasks/upt-1", pullRequests=[
            dict(number=8, host="github.com", repository="uptonm/agent-tools", snapshot=dict(state="merged"))])
        self.db.execute("INSERT INTO orchestration_v2_projection_threads VALUES ('mcp:launch:test', ?)",
                        (json.dumps(data),))
        w.CLI.write_text('#!/bin/sh\necho \'{"issue":{"identifier":"UPT-1","state":{"type":"completed"}}}\'\n')
        w.CLI.chmod(0o700)
        self.enterContext(patch.object(w, "idle", return_value=True))
        self.enterContext(patch.object(w, "mounted", return_value=False))

    def test_only_approved_outputs(self):
        other = self.path/"apps/mcp/.next/other"
        other.touch()
        (self.path/"node_modules/link").symlink_to(other)
        w.clean(self.db, *self.candidate, False)
        self.assertTrue((self.path/"node_modules").exists())
        w.clean(self.db, *self.candidate, True)
        self.assertTrue(other.exists())
        self.assertEqual(list(w.candidates()), [])
        self.assertTrue((self.path/".git").exists())

    def test_unmerged_or_dirty(self):
        (self.path/"work").touch()
        w.clean(self.db, *self.candidate, True)
        w.git(self.path, "add", "work")
        w.git(self.path, "commit", "-m", "Unmerged")
        self.assertEqual(list(w.candidates()), [])
        w.clean(self.db, *self.candidate, True)
        self.assertTrue((self.path/"node_modules").exists())

    def test_pending_or_running(self):
        self.db.execute("INSERT INTO orchestration_v2_projection_runtime_requests VALUES ('mcp:launch:test', NULL)")
        w.clean(self.db, *self.candidate, True)
        self.db.execute("UPDATE orchestration_v2_projection_runtime_requests SET resolved_at=7")
        self.db.execute("UPDATE orchestration_v2_projection_runs SET status='running'")
        w.clean(self.db, *self.candidate, True)
        self.assertTrue((self.path/"node_modules").exists())

    def test_busy_or_not_done(self):
        with patch.object(w, "idle", return_value=False):
            w.clean(self.db, *self.candidate, True)
        w.CLI.write_text(w.CLI.read_text().replace("completed", "started"))
        w.clean(self.db, *self.candidate, True)
        self.assertTrue((self.path/"node_modules").exists())

    def test_parent_link(self):
        parent = self.path/"apps"
        elsewhere = w.ROOT/"elsewhere"
        parent.rename(elsewhere)
        parent.symlink_to(elsewhere)
        with self.assertRaises(OSError):
            w.remove_output(self.path, w.OUTPUTS[1])
        self.assertTrue((elsewhere/"mcp/.next/cache").exists())


if __name__ == "__main__":
    unittest.main()
