import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from tools.check_release import main, needs_build


class ReleasePreflightTests(unittest.TestCase):
    tag = "v2.0.0-beta.64"

    def release(self, **changes):
        names = ["manifest.json", "manifest.sig", "nextup-app.zip",
                 "windows-manifest.json", "windows-manifest.sig", "nextup-windows-x64.zip",
                 "NextUp-Setup-2.0.0-beta.64-x64.exe", "NextUp-Setup-2.0.0-beta.64-x64.exe.sha256"]
        return {"tag_name": self.tag, "draft": False,
                "assets": [{"name": name, "state": "uploaded", "size": 100} for name in names],
                **changes}

    def test_new_version_builds(self):
        self.assertTrue(needs_build([[self.release(tag_name="v2.0.0-beta.63")]], self.tag))

    def test_existing_public_release_skips_even_on_later_page(self):
        self.assertFalse(needs_build([[], [self.release()]], self.tag))

    def test_complete_draft_skips_without_publishing(self):
        self.assertFalse(needs_build([[self.release(draft=True)]], self.tag))

    def test_partial_release_is_not_reported_as_success(self):
        with self.assertRaisesRegex(ValueError, "incomplete"):
            needs_build([[self.release(assets=[])]], self.tag)

    def test_zero_byte_asset_is_not_complete(self):
        release = self.release()
        release["assets"][0]["size"] = 0
        with self.assertRaisesRegex(ValueError, "manifest.json"):
            needs_build([[release]], self.tag)

    def test_malformed_response_fails_closed(self):
        with self.assertRaises(ValueError):
            needs_build({"message": "Bad credentials"}, self.tag)

    def test_api_failure_never_authorizes_build(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp) / "outputs"
            with patch.dict(os.environ, {"GITHUB_REPOSITORY": "example/NextUp",
                            "NEXTUP_RELEASE_TAG": self.tag, "GITHUB_OUTPUT": str(output)}):
                with patch("tools.check_release.subprocess.run", side_effect=subprocess.CalledProcessError(1, "gh")):
                    with self.assertRaises(subprocess.CalledProcessError):
                        main()
            self.assertFalse(output.exists())
