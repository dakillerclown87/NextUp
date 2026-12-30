"""No live accounts or requests needed for first run and backoff coverage."""
import asyncio
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, Mock

from studio.providers import ServiceError, Spotify
from studio.server import Studio
from studio.settings import Settings


def limited(quota=False, wait=75):
    error = ServiceError("429")
    error.status, error.retry_after, error.quota = 429, wait, quota
    return error


class SetupTests(unittest.IsolatedAsyncioTestCase):
    def test_poll_preference_upgrade_persistence_and_invalid_value(self):
        with tempfile.TemporaryDirectory() as home:
            path = Path(home) / "studio.json"
            path.write_text('{"channel":"test_channel"}')
            settings = Settings(path)
            self.assertEqual(settings.value["spotify_poll_mode"], "balanced")
            settings.save({"spotify_poll_mode": "saver"})
            with self.assertRaises(ValueError):
                settings.save({"spotify_poll_mode": "unsafe"})
            self.assertEqual(Settings(path).value["spotify_poll_mode"], "saver")
            self.assertEqual(Settings(path).value["channel"], "test_channel")

    async def test_only_new_profiles_are_fresh(self):
        with tempfile.TemporaryDirectory() as home:
            first = Studio(Mock(), home)
            self.assertTrue(first.fresh_profile)
            await first.cleanup()
            # Even skipping before saving settings leaves an existing profile.
            second = Studio(Mock(), home)
            self.assertFalse(second.fresh_profile)
            second.settings.save({"channel": "test_channel"})
            await second.cleanup()
            updated = Studio(Mock(), home)
            self.assertFalse(updated.fresh_profile)
            self.assertEqual(updated.settings.value["channel"], "test_channel")
            await updated.cleanup()


class LimitTests(unittest.IsolatedAsyncioTestCase):
    async def test_concurrent_callers_and_relaunch_respect_header(self):
        with tempfile.TemporaryDirectory() as home:
            settings = Settings(Path(home) / "studio.json")
            client = Spotify(None, settings, None)
            async def fail(*args, **kwargs):
                await asyncio.sleep(0)
                raise limited()
            client._call = AsyncMock(side_effect=fail)
            errors = await asyncio.gather(client.api("GET", "me/player"),
                                          client.check_devices(), client.playlist("a"*22),
                                          client.api("POST", "me/player/queue"),
                                          return_exceptions=True)
            self.assertEqual([e.status for e in errors], [429]*4)
            client._call.assert_awaited_once()
            again = Spotify(None, settings, None)
            again._call = AsyncMock(return_value={})
            self.assertGreater(again.limit.seconds, 72)
            with self.assertRaises(ServiceError):
                await again.api("GET", "search")
            again._call.assert_not_awaited()
            again.limit.deadline = 0
            await again.api("GET", "me/player")
            again._call.assert_awaited_once()
            self.assertIsNone(Spotify(None, settings, None).limit.snapshot())

    async def test_quota_reason_and_retry_after_from_real_response_shape(self):
        session = Mock()
        response = session.request.return_value = AsyncMock()
        response.__aenter__.return_value = response
        response.status = 429
        response.headers = {"Retry-After":"6300"}
        response.json.return_value = {"error":{"status":429, "reason":"QUOTA_EXCEEDED"}}
        client = Spotify(session, None, None)
        client.token = AsyncMock(return_value="fixture")
        with self.assertRaises(ServiceError):
            await client.api("GET", "me/player")
        self.assertTrue(client.limit.quota)
        self.assertGreater(client.limit.seconds, 6298)
        with self.assertRaises(ServiceError):
            await client.check_devices()
        client.limit.deadline = 0
        with self.assertRaises(ServiceError):
            await client.api("GET", "me/player")
        session.request.assert_called_once()
        self.assertEqual(client.api_counts["playback"], 1)
        self.assertEqual(sum(client.api_counts.values()), 1)
        response.status = 200
        response.json.return_value = {"devices":[]}
        await client.check_devices()
        self.assertIsNone(client.limit.snapshot())
        self.assertEqual(client.api_counts["devices"], 1)

    async def test_recurring_429_does_not_retry_forever(self):
        client = Spotify(None, None, None)
        client._call = AsyncMock(side_effect=limited(wait=1))
        for n in range(8):
            client.limit.deadline = 0
            with self.assertRaises(ServiceError):
                await client.api("GET", "me/player")
        self.assertEqual(client._call.await_count, 4)
        self.assertTrue(client.limit.manual)
