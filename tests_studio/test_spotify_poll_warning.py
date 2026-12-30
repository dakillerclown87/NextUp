"""Spotify outages shouldn't overwrite a real playback error or change the queue."""
import asyncio
import time
import unittest
from unittest.mock import AsyncMock, Mock, patch

from studio.playback import Conductor
from studio.providers import ServiceError


class SpotifyMonitorTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        queue = Mock()
        queue.state = {"items": [], "current": None}
        queue.settings.value = {"provider_mode": "mixed", "fallback_enabled": False,
                                "spotify_follow_current_playlist": True}
        spotify = Mock(connected=True)
        spotify.api = AsyncMock()
        self.player = Conductor(queue, spotify, Mock(), Mock())

    async def test_recover_while_idle_without_losing_other_errors(self):
        c = self.player
        c.poll_failure(TimeoutError("private"), 5, "playback")
        self.assertIn("reach Spotify", c.snapshot()["error"])
        c.spotify.api.return_value = {}
        await c.poll_spotify()
        self.assertFalse(c.snapshot()["error"])
        c.error = "Previous start failed"
        c.poll_failure(TimeoutError(), 5, "playback")
        await c.poll_spotify()
        self.assertEqual(c.snapshot()["error"], "Previous start failed")
        c.queue.finish.assert_not_called()

    async def test_follow_and_playback_share_one_empty_sample(self):
        c = self.player
        c.spotify.api.return_value = {}
        with patch("studio.playback.asyncio.sleep", new=AsyncMock(side_effect=[None, asyncio.CancelledError()])):
            with self.assertRaises(asyncio.CancelledError):
                await c.monitor()
        c.spotify.api.assert_awaited_once_with("GET", "me/player")
        self.assertFalse(c.poll_warning)

    async def test_idle_hour_counts_and_new_playback_detection(self):
        c = self.player
        c.spotify.api.return_value = {}
        elapsed = 0
        async def clock(seconds):
            nonlocal elapsed
            elapsed += seconds
            if elapsed > 3600:
                raise asyncio.CancelledError()
        with patch("studio.playback.asyncio.sleep", new=clock):
            with self.assertRaises(asyncio.CancelledError):
                await c.monitor()
        # First three checks at 2s, seven at 10s, ten at 20s, then 60s.
        self.assertEqual(c.spotify.api.await_count, 75)
        self.assertEqual(c.poll_delay(), 60)
        item = {"id": "b"*22, "name": "Song", "artists": [], "duration_ms": 210000, "album": {}}
        c.spotify.api.return_value = {"is_playing": True, "item": item, "progress_ms": 13000}
        await c.poll_spotify()
        self.assertEqual(c.status, "Playing")
        self.assertEqual(c.poll_delay(), 2)
        for _ in range(3):
            await c.poll_spotify()
        self.assertEqual(c.poll_delay(), 5)
        c.spotify.api.return_value["progress_ms"] = 206000
        await c.poll_spotify()
        self.assertEqual(c.poll_delay(), 2)

    async def test_live_preset_change_wakes_idle_monitor(self):
        c = self.player
        for _ in range(20):
            await c.poll_spotify({})
        self.assertEqual(c.poll_delay(), 60)
        elapsed = 0
        async def switch_mode(seconds):
            nonlocal elapsed
            elapsed += seconds
            if elapsed > 1:
                raise asyncio.CancelledError()
            c.queue.settings.value["spotify_poll_mode"] = "performance"
        c.spotify.api.return_value = {}
        with patch("studio.playback.asyncio.sleep", new=switch_mode):
            with self.assertRaises(asyncio.CancelledError):
                await c.monitor()
        c.spotify.api.assert_awaited_once_with("GET", "me/player")
        self.assertEqual(c.poll_delay(), 2)

    async def test_paused_player_slows_down_and_restarts_for_each_preset(self):
        c = self.player
        item = {"id": "a"*22, "name": "Song", "artists": [], "duration_ms": 180000}
        for mode, seconds in (("performance", 2), ("balanced", 5), ("saver", 10)):
            c.queue.settings.value["spotify_poll_mode"] = mode
            data = {"is_playing": False, "item": item, "progress_ms": 6000}
            for _ in range(10):
                await c.poll_spotify(data)
            self.assertEqual(c.poll_delay(), 20)
            for _ in range(10):
                await c.poll_spotify(data)
            self.assertEqual(c.poll_delay(), 60)
            data["progress_ms"] = 10000
            await c.poll_spotify(data)
            self.assertEqual(c.poll_delay(), 2)
            data["is_playing"] = True
            for _ in range(3):
                await c.poll_spotify(data)
            self.assertEqual(c.poll_delay(), seconds)

    async def test_http_status_is_actionable_and_credential_free(self):
        c = self.player
        e = ServiceError("private")
        for status, phrase in [(401, "Reconnect Spotify"), (403, "User Management"), (429, "rate limit")]:
            e.status, e.retry_after = status, 90
            c.poll_failure(e, 1, "playback")
            self.assertIn(phrase, c.snapshot()["error"])
            self.assertNotIn("private", c.snapshot()["error"])
            c.diag.add.assert_called_with("spotify_poll", f"playback: HTTP {status}")
        self.assertGreater(c.poll_retry_at, time.monotonic()+89)

    async def test_non_track_playlist_item_does_not_break_status(self):
        c = self.player
        uri = "spotify:playlist:" + "a"*22
        data = {"context": {"uri": uri}, "item": {"type":"episode"}, "is_playing": True}
        self.assertFalse(await c.continuation.capture_context(data))
        item = {"id": "b"*22, "name": "test", "artists": [], "duration_ms": 35000, "album": None}
        data["item"] = item
        c.spotify.api.return_value = {"queue": [None, {"type":"episode"}, dict(item, id="c"*22)]}
        self.assertTrue(await c.continuation.capture_context(data))
        self.assertEqual(c.continuation.context["return_track"]["id"], "c"*22)
