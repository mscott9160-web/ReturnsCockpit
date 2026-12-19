import assert from "node:assert/strict";
import test from "node:test";
import {
  dateLabel,
  gainClass,
  totalReturnLabel,
  greeting,
  initials,
  signedMoney,
} from "./format.ts";

test("the greeting follows the time of day", () => {
  const at = (hour: number) => greeting(new Date(2026, 0, 5, hour));
  assert.deepEqual(
    [0, 4, 5, 11, 12, 16, 17, 23].map(at),
    [
      "evening",
      "evening",
      "morning",
      "morning",
      "afternoon",
      "afternoon",
      "evening",
      "evening",
    ].map((part) => `Good ${part}.`),
  );
});

test("gains, losses and zero differ in sign, word and color", () => {
  const describe = (value: number) => [
    signedMoney(value),
    totalReturnLabel(value),
    gainClass(value),
  ];
  assert.deepEqual(describe(1234.5), ["+$1,234.50", "total gain", "positive-text"]);
  assert.deepEqual(describe(-500), ["-$500.00", "total loss", "negative-text"]);
  // Leftover rounding from share calculations must not read as a loss.
  for (const value of [0, -0, 1e-13, -1e-13, -0.004])
    assert.deepEqual(describe(value), ["$0.00", "no change", undefined]);
});

test("initials come from the email name, with a neutral mark for the local demo", () => {
  assert.equal(initials("ada.lovelace@example.com"), "AL");
  assert.equal(initials("grace_b_hopper+test@example.com"), "GB");
  assert.equal(initials("sam42@example.com"), "S");
  assert.equal(initials("42@example.com"), "?");
  assert.equal(initials(undefined), "D");
});

test("dates show their year and stay on the day entered", () => {
  assert.equal(dateLabel("2024-06-10"), "Jun 10, 2024");
  assert.equal(dateLabel("2026-01-01"), "Jan 1, 2026");
  assert.equal(dateLabel("2025-12-31"), "Dec 31, 2025");
});
