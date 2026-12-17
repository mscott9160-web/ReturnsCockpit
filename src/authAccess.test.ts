import assert from "node:assert/strict";
import test from "node:test";
import { isSignedIn } from "../supabase/functions/market-data/access.ts";
import { readAuthLink } from "./auth.ts";

test("only a token the auth server accepts counts as signed in", async () => {
  const calls: string[] = [];
  const answer = (status: number) => async (url: string | URL | Request) => {
    calls.push(String(url));
    return new Response("{}", { status });
  };
  const check = (authorization: string | null, status: number) =>
    isSignedIn(authorization, "https://project.test", "anon", answer(status));

  assert.equal(await check("Bearer user", 200), true);
  assert.deepEqual(calls, ["https://project.test/auth/v1/user"]);
  assert.equal(await check("Bearer anon", 403), false);
  assert.equal(await check(null, 200), false);
  assert.equal(await check("Basic user", 200), false);
  assert.equal(await isSignedIn("Bearer user", undefined, "anon", answer(200)), false);
  const offline = async () => Promise.reject(new Error("offline"));
  assert.equal(await isSignedIn("Bearer user", "https://project.test", "anon", offline), false);
});

test("email links are read for password recovery and for errors", () => {
  assert.deepEqual(readAuthLink(""), { recovery: false, error: "" });
  assert.deepEqual(readAuthLink("#access_token=a&type=signup"), { recovery: false, error: "" });
  assert.deepEqual(readAuthLink("#access_token=a&type=recovery"), { recovery: true, error: "" });
  const expired = readAuthLink("#error=access_denied&error_code=otp_expired&type=recovery");
  assert.equal(expired.recovery, false);
  assert.match(expired.error, /expired or was already used/);
});
