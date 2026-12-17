import assert from "node:assert/strict";
import test from "node:test";
import { greeting, initials } from "./format.ts";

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

test("initials come from the email name, with a neutral mark for the local demo", () => {
  assert.equal(initials("ada.lovelace@example.com"), "AL");
  assert.equal(initials("grace_b_hopper+test@example.com"), "GB");
  assert.equal(initials("sam42@example.com"), "S");
  assert.equal(initials("42@example.com"), "?");
  assert.equal(initials(undefined), "D");
});
