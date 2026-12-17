import assert from "node:assert/strict";
import test from "node:test";
import { signedInUserId, takeQuoteAllowance } from "../supabase/functions/market-data/access.ts";
import { readAuthLink } from "./auth.ts";

test("only a token the auth server accepts counts as signed in", async () => {
  const calls: string[] = [];
  const answer = (status: number) => async (url: string | URL | Request) => {
    calls.push(String(url));
    return new Response(JSON.stringify({ id: "user-1" }), { status });
  };
  const check = (authorization: string | null, status: number) =>
    signedInUserId(authorization, "https://project.test", "anon", answer(status));

  assert.equal(await check("Bearer user", 200), "user-1");
  assert.deepEqual(calls, ["https://project.test/auth/v1/user"]);
  assert.equal(await check("Bearer anon", 403), null);
  assert.equal(await check(null, 200), null);
  assert.equal(await check("Basic user", 200), null);
  assert.equal(await signedInUserId("Bearer user", undefined, "anon", answer(200)), null);
  const offline = async () => Promise.reject(new Error("offline"));
  assert.equal(await signedInUserId("Bearer user", "https://project.test", "anon", offline), null);
});

test("the quote allowance is null whenever it cannot be confirmed", async () => {
  const bodies: string[] = [];
  const take = (response: () => Response, key: string | undefined = "service") =>
    takeQuoteAllowance("user-1", 25, "https://project.test", key, async (_url, init) => {
      bodies.push(String(init?.body));
      return response();
    });
  assert.equal(await take(() => Response.json(5)), 5);
  assert.equal(await take(() => Response.json(0)), 0);
  assert.deepEqual(JSON.parse(bodies[0]), { for_user: "user-1", wanted: 25 });
  assert.equal(await take(() => Response.json({}, { status: 404 })), null);
  assert.equal(await take(() => Response.json({ message: "unexpected" })), null);
  assert.equal(await take(() => Response.json(5), ""), null);
});

test("email links are read for password recovery and for errors", () => {
  assert.deepEqual(readAuthLink(""), { recovery: false, error: "" });
  assert.deepEqual(readAuthLink("#access_token=a&type=signup"), { recovery: false, error: "" });
  assert.deepEqual(readAuthLink("#access_token=a&type=recovery"), { recovery: true, error: "" });
  const expired = readAuthLink("#error=access_denied&error_code=otp_expired&type=recovery");
  assert.equal(expired.recovery, false);
  assert.match(expired.error, /expired or was already used/);
});
