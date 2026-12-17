import assert from "node:assert/strict";
import test from "node:test";
import type { ErrorEvent } from "@sentry/react";
import { redact, scrubEvent } from "./errorReporting.ts";

test("reports keep the kind of error but nothing about the person or portfolio", () => {
  assert.equal(
    redact("Could not save AAPL buy of 1,250.5 shares for jane.doe@example.com"),
    "Could not save [symbol] buy of [number] shares for [email]",
  );
  assert.equal(
    redact("GET /rest/v1/transactions?workspace_id=eq.1b4e28ba-2fa1-11d2-883f-0016d3cca427 failed"),
    "[symbol] /rest/v[number]/transactions?[removed] failed",
  );
  assert.equal(redact("Delete BRK.B 3a1f2c4e-0000-4000-8000-000000000001"), "Delete [symbol] [id]");
  assert.equal(
    redact("Cannot read properties of undefined"),
    "Cannot read properties of undefined",
  );
});

test("events lose user details, trails, extras, and address details", () => {
  const event = {
    type: undefined,
    message: "Total 512.40 for MSFT",
    user: { email: "jane@example.com", ip_address: "1.2.3.4" },
    breadcrumbs: [{ message: "AAPL 10 shares" }],
    extra: { ledger: [1, 2] },
    tags: { email: "jane@example.com" },
    request: {
      url: "https://foliorecap.app/#access_token=secret&type=recovery",
      headers: { Cookie: "session" },
    },
    exception: { values: [{ type: "TypeError", value: "x is 42 for jane@example.com" }] },
    contexts: { browser: { name: "Firefox" } },
  } as unknown as ErrorEvent;
  const scrubbed = scrubEvent(event);
  assert.equal(scrubbed.message, "Total [number] for [symbol]");
  assert.equal(scrubbed.user, undefined);
  assert.equal(scrubbed.breadcrumbs, undefined);
  assert.equal(scrubbed.extra, undefined);
  assert.equal(scrubbed.tags, undefined);
  assert.deepEqual(scrubbed.request, { url: "https://foliorecap.app/" });
  assert.deepEqual(scrubbed.exception?.values, [
    { type: "TypeError", value: "x is [number] for [email]" },
  ]);
  assert.deepEqual(scrubbed.contexts, { browser: { name: "Firefox" } });
});
