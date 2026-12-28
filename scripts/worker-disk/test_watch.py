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
            with patch.object(w, "stop_dispatch") as stop:
                w.measure(True)
                w.measure(True)
                stop.assert_called_once()
            self.assertEqual(send.call_count, 3)

    def test_failed_stop_retries_without_repeating_blocker(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(w, "STATE", Path(folder)/"state"), \
                patch.object(w.shutil, "disk_usage", return_value=(100, 95, 5)), \
                patch.object(w, "stop_dispatch", side_effect=[OSError, None]) as stop, \
                patch.object(w, "alert") as alert:
            with self.assertRaises(RuntimeError):
                w.measure(True)
            w.measure(True)
            self.assertEqual(stop.call_count, 2)
            alert.assert_called_once_with(2, 5, 0, False)


    def test_cleanup_failure_and_large_leftovers_share_one_alert(self):
        with tempfile.TemporaryDirectory() as folder, patch.object(w, "STATE", Path(folder)/"state"), \
                patch.object(w.shutil, "disk_usage", return_value=(100, 40, 60)), \
                patch.object(w, "notify") as notify:
            w.report_problem(False, 0)
            notify.assert_not_called()
            w.report_problem(True, 0)
            w.report_problem(False, 10 * w.GIB)
            notify.assert_called_once()
            w.report_problem(False, 0)
            w.report_problem(False, 10 * w.GIB)
            self.assertEqual(notify.call_count, 2)

    def test_dispatch_target_and_redacted_reply(self):
        with patch.dict(w.os.environ, WORKER_NAME="VM", WORKER_ENVIRONMENT="env"), \
                patch.object(w, "command", return_value='{"message":"It worked."}') as call:
            w.stop_dispatch()
            call.assert_called_once_with(w.CLI, "--as", "worker-disk", "machines", "stop-dispatch",
                                         "--machine", "VM", "--environment", "env", "--confirm")
            call.return_value = '{}'
            with self.assertRaises(RuntimeError):
                w.stop_dispatch()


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
        data = dict(settledAt="today", worktreePath=str(self.path), branch="tasks/upt-1", pullRequests=[
            dict(number=8, endedWatch=dict(headSha=self.candidate[2], passed=True, checksPending=False),
                 host="github.com", repository="uptonm/agent-tools", snapshot=dict(state="merged"))])
        self.db.execute("INSERT INTO orchestration_v2_projection_threads VALUES ('mcp:launch:test', ?)",
                        (json.dumps(data),))
        w.CLI.write_text('#!/bin/sh\necho \'{"issue":{"identifier":"UPT-1","state":{"type":"completed"}}}\'\n')
        w.CLI.chmod(0o700)
        self.enterContext(patch.object(w, "idle", return_value=True))
        self.enterContext(patch.object(w, "mounted", return_value=False))

    def test_only_approved_outputs(self):
        other = self.path/"apps/mcp/.next/other"
        other.touch()
        (self.path/"node_modules/link").symlink_to(".bun/package/node_modules/pkg")
        (self.path/w.OUTPUTS[2]/"_0123456789abc._.js").touch()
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

    def test_stash(self):
        (self.path/"note").touch()
        w.git(self.path, "stash", "push", "-u")
        w.clean(self.db, *self.candidate, True)
        self.assertTrue((self.path/"node_modules").exists())
        self.assertTrue(w.git(self.path, "stash", "list"))

    def test_retryable_or_unsettled(self):
        for status in ("failed", "cancelled", "interrupted"):
            self.db.execute("UPDATE orchestration_v2_projection_runs SET status=?", (status,))
            self.db.execute("UPDATE orchestration_v2_projection_threads SET payload_json=json_set(payload_json, '$.settledAt', NULL)")
            w.clean(self.db, *self.candidate, True)
            self.assertTrue((self.path/"node_modules").exists())

    def test_completion_signal_and_repeat(self):
        self.db.execute("UPDATE orchestration_v2_projection_runs SET completed_at=NULL")
        ticks = 0
        def tick(_):
            nonlocal ticks
            ticks += 1
            if ticks == 1:
                self.db.execute("UPDATE orchestration_v2_projection_runs SET completed_at=7")
            if ticks == 3:
                raise StopIteration
        with patch.object(w.time, "sleep", side_effect=tick), \
                patch.object(w, "command") as start, \
                patch.object(w.shutil, "disk_usage", return_value=(100, 10, 90)):
            with self.assertRaises(StopIteration):
                w.listen(self.db)
            start.assert_called_once_with("systemctl", "--user", "start", "--no-block", "agent-tools-disk.service")
        w.clean(self.db, *self.candidate, True)
        w.clean(self.db, *self.candidate, True)
        self.assertEqual(list(w.candidates()), [])

    def test_resume_during_isolation(self):
        original = w.rename
        def resume(*args):
            original(*args)
            if args[-1] == "output":
                self.db.execute("INSERT INTO orchestration_v2_projection_runs VALUES ('mcp:launch:test', 2, 'running', NULL)")
        with patch.object(w, "rename", resume), self.assertRaises(RuntimeError):
            w.clean(self.db, *self.candidate, True)
        self.assertTrue(all((self.path/item).exists() for item in w.OUTPUTS))

    def test_successor_recreates_directory(self):
        original = w.rename
        def rebuild(*args):
            original(*args)
            if args[-1] == "output":
                replacement = self.path/"node_modules"
                replacement.mkdir()
                (replacement/"notes").touch()
        with patch.object(w, "rename", rebuild), patch.object(w.shutil, "rmtree") as delete:
            with self.assertRaises(OSError):
                w.clean(self.db, *self.candidate, True)
            delete.assert_not_called()
        self.assertTrue((self.path/"node_modules/notes").exists())
        self.assertEqual(len(list(w.ROOT.glob(".worker-disk-*/output"))), 1)

    def test_failed_run_only_after_independent_terminal_proof(self):
        self.db.execute("UPDATE orchestration_v2_projection_runs SET status='failed'")
        w.CLI.write_text(w.CLI.read_text().replace("completed", "started"))
        w.clean(self.db, *self.candidate, True)
        self.assertTrue((self.path/"node_modules").exists())
        w.CLI.write_text(w.CLI.read_text().replace("started", "completed"))
        w.clean(self.db, *self.candidate, True)
        self.assertEqual(list(w.candidates()), [])

    def test_unfinished_watch(self):
        self.db.execute("UPDATE orchestration_v2_projection_threads SET payload_json=json_remove(payload_json, '$.pullRequests[0].endedWatch')")
        w.clean(self.db, *self.candidate, True)
        self.assertTrue((self.path/"node_modules").exists())

    def test_reused_branch(self):
        self.db.execute("INSERT INTO orchestration_v2_projection_threads VALUES ('other', ?)",
                        (json.dumps(dict(branch="tasks/upt-1", worktreePath="another")),))
        w.clean(self.db, *self.candidate, True)
        self.assertTrue((self.path/"node_modules").exists())

    def test_mount_and_unknown_files(self):
        with patch.object(w, "mounted", return_value=True):
            w.clean(self.db, *self.candidate, True)
        for item in w.OUTPUTS:
            (self.path/item/".env.local").touch()
        w.clean(self.db, *self.candidate, True)
        self.assertTrue(all((self.path/item/".env.local").exists() for item in w.OUTPUTS))

    def test_parent_link(self):
        parent = self.path/"apps"
        elsewhere = w.ROOT/"elsewhere"
        parent.rename(elsewhere)
        parent.symlink_to(elsewhere)
        with self.assertRaises(OSError):
            w.remove_output(self.path, w.OUTPUTS[1], lambda: True, True)
        self.assertTrue((elsewhere/"mcp/.next/cache").exists())


if __name__ == "__main__":
    unittest.main()
