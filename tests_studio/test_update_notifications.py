"""Offline signed Windows release, preferences and activation handoff."""
import asyncio
import base64
import hashlib
import io
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import AsyncMock, Mock

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from studio import __version__
from studio.settings import Settings
from studio.updater import Updater, WINDOWS_ASSETS


class UpdateTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.settings = Settings(self.home / "userdata/studio.json")
        self.up = Updater(Mock(), self.home, self.home)
        self.up.bundled = True
        key = Ed25519PrivateKey.generate()
        public = key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
        self.up.publisher = dict(repository="owner/repo", channel="beta",
                                 public_key=base64.b64encode(public).decode())
        self.current = self.home / "current.json"
        self.current.write_text(json.dumps(dict(version=__version__)))
        self.tag = "20.0.0-beta.12"
        self.pending = self.home / "pending.json"
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as z:
            for name in ("studio/__init__.py", "studio/server.py", "requirements.txt",
                         "entry.py", "runtime/python.exe", "runtime/python313.dll"):
                z.writestr(name, "")
            z.writestr("bundle.json", json.dumps(dict(product="nextup", version=self.tag)))
        archive = buf.getvalue()
        manifest = json.dumps(dict(version=self.tag, format=1, platform="windows-x64",
                                  size=len(archive), sha256=hashlib.sha256(archive).hexdigest())).encode()
        self.data = dict(zip(WINDOWS_ASSETS, [archive, manifest, base64.b64encode(key.sign(manifest))]))
        def release(tag):
            return dict(tag_name="v"+tag, draft=False, prerelease=True, body="New features",
                        assets=[dict(name=n, browser_download_url=
                                     f"https://github.com/owner/repo/releases/download/v{tag}/{n}")
                                for n in WINDOWS_ASSETS])
        self.data["releases"] = json.dumps([release("20.0.0-beta.9"), release(self.tag),
                                            dict(release("21.0.0"), draft=True)]).encode()
        self.up.get = AsyncMock(side_effect=lambda url, limit: self.data[url.split("/")[-1]])

    async def test_ask_first_then_accept_and_stage_once(self):
        await self.up.check_automatically(self.settings)
        self.assertEqual(self.up.snapshot()["tag"], self.tag)
        self.assertEqual(self.up.get.await_count, 1)
        self.assertFalse(self.pending.exists())
        await self.up.stage()
        self.assertTrue(self.up.snapshot()["ready"])
        with self.assertRaises(ValueError):
            await self.up.stage()
        self.assertEqual(self.up.get.await_count, 4)

    async def test_automatic_install_uses_next_launch_and_preserves_preferences(self):
        self.settings.save(dict(update_mode="automatic", channel="streamer"))
        before = self.settings.path.read_bytes()
        self.up.wake.set()
        await asyncio.wait_for(self.up.watch(Settings(self.settings.path), Mock()), timeout=4)
        self.assertEqual(json.loads(self.pending.read_text())["version"], self.tag)
        self.assertEqual(json.loads(self.current.read_text())["version"], __version__)
        self.assertTrue((self.home / "versions" / self.tag / "entry.py").is_file())
        self.assertEqual(before, self.settings.path.read_bytes())

    async def test_manual_and_stable_and_rollback(self):
        self.settings.save(dict(update_mode="manual"))
        await self.up.check_automatically(self.settings)
        self.up.get.assert_not_awaited()
        self.up.publisher["channel"] = "stable"
        await self.up.check()
        self.assertIsNone(self.up.release)
        self.up.publisher["channel"] = "beta"
        self.settings.save(dict(update_mode="automatic"))
        (self.home / "previous.json").write_text(json.dumps(dict(version=self.tag)))
        await self.up.check_automatically(self.settings)
        self.assertFalse(self.pending.exists())
        self.assertIn("paused", self.up.error)

    async def test_invalid_download_never_activates_and_retry_recovers(self):
        self.settings.save(dict(update_mode="automatic"))
        sig = self.data[WINDOWS_ASSETS[2]]
        self.data[WINDOWS_ASSETS[2]] = base64.b64encode(bytes(64))
        with self.assertRaises(ValueError):
            await self.up.check_automatically(self.settings)
        self.assertFalse(self.pending.exists())
        self.assertFalse(self.up.busy)
        self.assertTrue(self.up.error)
        self.data[WINDOWS_ASSETS[2]] = sig
        await self.up.check_automatically(self.settings)
        self.assertTrue(self.pending.exists())
        self.assertFalse(self.up.error)

    async def test_opt_out_during_download_and_no_overlapping_checks(self):
        self.settings.save(dict(update_mode="automatic"))
        await self.up.check()
        async def download(url, limit):
            with self.assertRaises(ValueError):
                await self.up.check()
            self.settings.save(dict(update_mode="manual"))
            return self.data[url.split("/")[-1]]
        self.up.get = download
        await self.up.stage(automatic=self.settings)
        self.assertFalse(self.pending.exists())
        self.assertFalse((self.home / "staging-download").exists())
