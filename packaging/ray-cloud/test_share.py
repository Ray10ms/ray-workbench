"""Run with python -I test_share.py. All protocol exchanges use temporary folders."""

import importlib.util
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = Path(__file__).with_name("share.py")
spec = importlib.util.spec_from_file_location("share", SCRIPT)
share = importlib.util.module_from_spec(spec)
spec.loader.exec_module(share)


class ShareTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.laptop = Path(temp.name).resolve() / "laptop"
        self.vps = self.laptop.with_name("cloud")
        self.laptop.mkdir()
        self.vps.mkdir()
        self.state = {}

    def exchange(self):
        with subprocess.Popen(
            [sys.executable, "-I", str(SCRIPT), "--serve", str(self.vps)],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        ) as child:
            try:
                self.state, counts = share.sync(self.laptop, self.state, child.stdout, child.stdin)
                self.assertEqual(child.wait(timeout=10), 0)
                self.assertEqual(child.stderr.read(), b"")
                return counts
            finally:
                if child.poll() is None:
                    child.kill()

    def test_protocol_bidirectional_binary_and_conflicts(self):
        (self.laptop / "Juni").mkdir()
        doc = "Juni/Laporan hari ini ✓.pdf"
        (self.laptop / doc).write_bytes(b"\x00\r\n\x1a\xff")
        (self.vps / "empty").touch()
        self.assertEqual(self.exchange(), {"upload": 1, "download": 1, "konflik": 0, "dilewati": 0})
        self.assertEqual((self.vps / doc).read_bytes(), (self.laptop / doc).read_bytes())
        self.assertEqual((self.laptop / "empty").read_bytes(), b"")
        self.assertNotIn("Laporan", json.dumps(self.state))
        (self.vps / doc).write_bytes(b"cloud")
        (self.laptop / doc).write_bytes(b"laptop")
        self.assertEqual(self.exchange()["konflik"], 1)
        for folder in (self.laptop, self.vps):
            self.assertEqual((folder / doc).read_bytes(), b"cloud")
            copy, = (folder / "Juni").glob("*konflik*")
            self.assertEqual(copy.read_bytes(), b"laptop")
        self.assertFalse(any(self.exchange().values()))

    def test_one_sided_edits_and_local_deletion(self):
        local = self.laptop / "notes.md"
        remote = self.vps / "notes.md"
        remote.write_bytes(b"a")
        self.exchange()
        local.write_bytes(b"b")
        self.assertEqual(self.exchange()["upload"], 1)
        self.assertEqual(remote.read_bytes(), b"b")
        local.unlink()
        self.assertFalse(any(self.exchange().values()))
        self.assertFalse(any(self.exchange().values()))
        self.assertFalse(local.exists())
        self.assertEqual(remote.read_bytes(), b"b")
        remote.write_bytes(b"c")
        self.assertEqual(self.exchange()["download"], 1)
        self.assertEqual(local.read_bytes(), b"c")
        remote.unlink()
        self.assertFalse(any(self.exchange().values()))
        self.assertFalse(remote.exists())
        self.assertEqual(local.read_bytes(), b"c")

    def test_retry_after_conflicting_copy_was_already_uploaded(self):
        (self.vps / "report.md").write_bytes(b"remote")
        (self.laptop / "report.md").write_bytes(b"mine")
        copy = f"report (konflik laptop {share.digest(b'mine')[:12]}).md"
        (self.vps / copy).write_bytes(b"mine")
        self.assertEqual(self.exchange()["konflik"], 1)
        self.assertEqual((self.laptop / "report.md").read_bytes(), b"remote")
        self.assertEqual((self.laptop / copy).read_bytes(), b"mine")
        self.assertFalse(any(self.exchange().values()))

    def test_excludes_private_and_nonportable_paths(self):
        for name in ("", "/a", "a/../b", "x//y", "nul.txt", "a:b", "x.", "x ", "x\\y",
                     ".git/config", "id_ed25519", "secrets.ini", "a/.env", "file.p12",
                     "node_modules/index.js", "sub/credentials.json", "bad.lnk"):
            self.assertFalse(share.allowed(name), name)
        (self.laptop / ".private").touch()
        (self.laptop / "notes").write_bytes(b"-----BEGIN OPENSSH PRIVATE KEY-----")
        (self.laptop / "settings.json").write_bytes(b'{"password": "redacted"}')
        outsider = self.laptop.parent / "other"
        outsider.write_bytes(b"personal")
        os.link(outsider, self.laptop / "hardlink")
        self.assertEqual(self.exchange()["dilewati"], 4)
        self.assertEqual(list(self.vps.iterdir()), [])
        with self.assertRaises(ValueError):
            share.write(self.vps, "../other", b"wrong", None)
        self.assertEqual(outsider.read_bytes(), b"personal")

    def test_stale_file_never_replaced(self):
        existing = self.laptop / "result"
        previous = share.digest(b"old")
        existing.write_bytes(b"keep")
        with self.assertRaises(ValueError):
            share.write(self.laptop, "result", b"new", previous)
        with self.assertRaises(FileExistsError):
            share.write(self.laptop, "result", b"new", None)
        self.assertEqual(existing.read_bytes(), b"keep")
        self.assertEqual([existing], list(self.laptop.iterdir()))
        with self.assertRaises(ValueError):
            share.read(self.laptop, "result", previous)
        with patch.object(share, "MAX_FILE", 3):
            self.assertEqual(share.scan(self.laptop), ({}, 1))
            with self.assertRaises(ValueError):
                share.write(self.vps, "big", b"1234", None)

    def test_bad_transfer_and_directory_links(self):
        with self.assertRaises(ValueError):
            share.payload(io.BytesIO(b"bad"), share.digest(b"good"), 4)
        with self.assertRaises(ValueError):
            share.payload(io.BytesIO(b"bad"), share.digest(b"new"), 3)
        try:
            (self.laptop / "linked").symlink_to(self.vps, target_is_directory=True)
        except OSError:
            self.skipTest("Directory symlink privilege unavailable")
        with self.assertRaises((OSError, ValueError)):
            share.write(self.laptop, "linked/escaped", b"new", None)
        self.assertEqual(list(self.vps.iterdir()), [])


if __name__ == "__main__":
    unittest.main()
