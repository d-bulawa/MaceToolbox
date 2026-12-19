"""Amazon Luna feed parsing (no network): python3 -m unittest discover -s games-api/tests"""

import os
import sys
import unittest
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("GAMES_DATA_DIR", "/tmp")

import gaming_free_games_tracker as tracker  # noqa: E402

NOW = datetime(2026, 12, 19, 12, tzinfo=timezone.utc)
FEED = {
    "updated": "2026-12-19T05:00:00+00:00",
    "games": [
        {"title": "Bloodshed", "url": "https://luna.amazon.com/claims/bloodshed-epic/abc?x=1", "platform": "epic"},
        {"title": "Arcadia Fallen", "url": "https://luna.amazon.com/claims/arcadia-fallen-aga/def", "platform": "aga"},
        {"title": "Evil Link", "url": "https://evil.example/claims/x", "platform": "gog"},
        {"title": "", "url": "https://luna.amazon.com/claims/empty", "platform": "epic"},
        "junk",
    ],
}


class LunaTest(unittest.TestCase):
    def test_parse(self):
        items = tracker.parse_luna(FEED, NOW)
        self.assertEqual([i["title"] for i in items], ["Bloodshed", "Arcadia Fallen", "Evil Link"])
        b, a, e = items
        self.assertEqual(b["store"], "Amazon Luna")
        self.assertEqual(b["type"], "prime_game")
        self.assertEqual(b["systems"], "PC (Epic)")
        self.assertEqual(a["systems"], "PC (Amazon Games)")
        self.assertEqual(b["id"], "luna:epic:bloodshed")
        self.assertEqual(b["url"], f"https://{tracker.LUNA_HOST}/claims/bloodshed-epic/abc?x=1")
        self.assertEqual(e["url"], f"https://{tracker.LUNA_HOST or 'luna.amazon.com'}/claims/home")

    def test_stale_or_broken_feed_is_an_error(self):
        with self.assertRaises(ValueError):
            tracker.parse_luna({**FEED, "updated": "2026-12-10T00:00:00+00:00"}, NOW)
        with self.assertRaises(ValueError):
            tracker.parse_luna({"updated": FEED["updated"]}, NOW)
        with self.assertRaises(ValueError):
            tracker.parse_luna({**FEED, "updated": "yesterday"}, NOW)


if __name__ == "__main__":
    unittest.main()
