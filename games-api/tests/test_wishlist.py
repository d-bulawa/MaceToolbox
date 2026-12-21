"""Steam wishlist sales and releases (no network): python3 -m unittest discover -s games-api/tests"""

import os
import sys
import unittest
from datetime import datetime, timezone
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ.setdefault("GAMES_DATA_DIR", "/tmp")

import gaming_free_games_tracker as tracker  # noqa: E402

NOW = datetime(2026, 12, 21, 12, tzinfo=timezone.utc)
TS = lambda y, m, d: int(datetime(y, m, d, tzinfo=timezone.utc).timestamp())  # noqa: E731

ITEMS = [
    {"appid": 10, "name": "Half Sale", "success": 1, "release": {"steam_release_date": TS(2020, 1, 1)},
     "best_purchase_option": {"discount_pct": 50, "formatted_final_price": "9,99€", "formatted_original_price": "19,99€",
                              "final_price_in_cents": "999", "active_discounts": [{"discount_end_date": TS(2027, 1, 5)}]}},
    {"appid": 11, "name": "Deep Sale", "release": {}, "best_purchase_option": {"discount_pct": 80, "formatted_final_price": "1,99€"}},
    {"appid": 12, "name": "Full Price", "release": {}, "best_purchase_option": {"discount_pct": 0, "formatted_final_price": "29,99€"}},
    {"appid": 20, "name": "Soon Day", "release": {"is_coming_soon": True, "steam_release_date": TS(2027, 1, 15), "coming_soon_display": "date_full", "is_preorder": True},
     "best_purchase_option": {"discount_pct": 10, "formatted_final_price": "44,99€"}},
    {"appid": 21, "name": "Soon Month", "release": {"is_coming_soon": True, "steam_release_date": TS(2027, 2, 1), "coming_soon_display": "date_month"}},
    {"appid": 22, "name": "Far Away", "release": {"is_coming_soon": True, "steam_release_date": TS(2028, 1, 1), "coming_soon_display": "date_full"}},
    {"appid": 23, "name": "TBA", "release": {"is_coming_soon": True, "coming_soon_display": "text_tba"}},
    {"appid": 30, "name": "Gone", "success": 2},
    "junk",
]


class WishlistTest(unittest.TestCase):
    def test_parse(self):
        w = tracker.parse_wishlist(ITEMS, NOW, soon_days=90)
        self.assertEqual([s["title"] for s in w["sales"]], ["Deep Sale", "Half Sale"])
        half = w["sales"][1]
        self.assertEqual(half["discount_pct"], 50)
        self.assertEqual(half["price"], "9,99€")
        self.assertEqual(half["original_price"], "19,99€")
        self.assertEqual(half["price_cents"], 999)
        self.assertTrue(half["ends"].startswith("2027-01-05"))
        self.assertEqual(half["url"], "https://store.steampowered.com/app/10/")
        self.assertEqual([r["title"] for r in w["releases"]], ["Soon Day", "Soon Month"])
        self.assertEqual(w["releases"][0]["release_date"], "2027-01-15")
        self.assertTrue(w["releases"][0]["preorder"])
        self.assertEqual(w["releases"][1]["precision"], "month")

    def test_skipped_without_steam_id(self):
        with mock.patch.dict(os.environ, {"GAMES_STEAM_ID": ""}):
            self.assertTrue(tracker.get_wishlist({})["skipped"])

    def test_new_sales_and_error_keeps_old(self):
        with mock.patch.dict(os.environ, {"GAMES_STEAM_ID": "1"}), \
             mock.patch.object(tracker, "fetch_wishlist_appids", return_value=[10, 11]), \
             mock.patch.object(tracker, "fetch_store_items", return_value=ITEMS[:2]):
            w = tracker.get_wishlist({"wishlist_seen": ["steam:10:50"]})
        self.assertEqual({s["title"]: s["new"] for s in w["sales"]}, {"Deep Sale": True, "Half Sale": False})
        self.assertEqual(w["seen"], ["steam:10:50", "steam:11:80"])
        self.assertEqual(w["total"], 2)
        with mock.patch.dict(os.environ, {"GAMES_STEAM_ID": "1"}), \
             mock.patch.object(tracker, "fetch_wishlist_appids", side_effect=RuntimeError("private")):
            e = tracker.get_wishlist({"wishlist": w, "wishlist_seen": w["seen"]})
        self.assertIn("private", e["error"])
        self.assertEqual(len(e["sales"]), 2)
        self.assertEqual(e["seen"], w["seen"])


if __name__ == "__main__":
    unittest.main()
