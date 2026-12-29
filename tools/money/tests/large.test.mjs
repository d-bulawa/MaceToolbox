import { test } from "node:test";
import assert from "node:assert/strict";
import { LARGE_DEFAULT, largeLimit, isLarge, isLargeBooking } from "../js/model/large.js";

test("limit: default 200, own amount, 0 stays 0, nonsense is the default", () => {
  assert.equal(LARGE_DEFAULT, 20000);
  assert.deepEqual([null, "", "x", "-5", "1.5", "0", "5000"].map(largeLimit), [20000, 20000, 20000, 20000, 20000, 0, 5000]);
});
test("only expenses from the limit on, no income, no transfers, 0 = off", () => {
  const b = (amount, category = "other") => isLargeBooking({ amount, category }, 20000);
  assert.deepEqual([b(-19999), b(-20000), b(-20001), b(20000), b(-50000, "transfer")], [false, true, true, false, false]);
  assert.equal(isLargeBooking({ amount: -99999, category: "other" }, 0), false);
  assert.equal(isLarge(0, 0), false);
});
