import assert from "node:assert/strict";
import test from "node:test";
import { deleteAccount } from "../supabase/functions/delete-account/deleteAccount.ts";

const config = { supabaseUrl: "https://project.test", anonKey: "anon", serviceRoleKey: "service" };

function authServer(overrides: Record<string, () => Response> = {}) {
  const calls: string[] = [];
  const answers: Record<string, () => Response> = {
    "GET user": () => Response.json({ id: "user-1", email: "ada@example.com" }),
    "POST token?grant_type=password": () => Response.json({ user: { id: "user-1" } }),
    "DELETE admin/users/user-1": () => Response.json({}),
    ...overrides,
  };
  const request = async (url: string | URL | Request, init?: RequestInit) => {
    const call = `${init?.method ?? "GET"} ${String(url).split("/auth/v1/")[1]}`;
    calls.push(call);
    return answers[call]();
  };
  return { calls, request };
}

test("the caller's own account is deleted after the password is checked", async () => {
  const { calls, request } = authServer();
  const result = await deleteAccount("Bearer user", "secret", config, request);
  assert.deepEqual(result, { status: 200, error: null });
  assert.deepEqual(calls, [
    "GET user",
    "POST token?grant_type=password",
    "DELETE admin/users/user-1",
  ]);
});

test("nothing is deleted unless every check passes", async () => {
  const status = (code: number) => () => new Response("{}", { status: code });
  const cases: [string | null, unknown, Record<string, () => Response>, number][] = [
    [null, "secret", {}, 401],
    ["Bearer user", "", {}, 400],
    ["Bearer user", { not: "text" }, {}, 400],
    ["Bearer anon", "secret", { "GET user": status(403) }, 401],
    ["Bearer user", "wrong", { "POST token?grant_type=password": status(400) }, 403],
    ["Bearer user", "secret", { "POST token?grant_type=password": status(429) }, 429],
    [
      "Bearer user",
      "secret",
      { "POST token?grant_type=password": () => Response.json({ user: { id: "someone-else" } }) },
      502,
    ],
  ];
  for (const [authorization, password, overrides, expected] of cases) {
    const { calls, request } = authServer(overrides);
    const result = await deleteAccount(authorization, password, config, request);
    assert.equal(result.status, expected);
    assert.ok(result.error);
    assert.ok(!calls.some((call) => call.startsWith("DELETE")));
  }
});

test("a failed deletion is never reported as done", async () => {
  const { request } = authServer({
    "DELETE admin/users/user-1": () => new Response("{}", { status: 500 }),
  });
  assert.equal((await deleteAccount("Bearer user", "secret", config, request)).status, 502);
  const offline = async () => Promise.reject(new Error("offline"));
  assert.equal((await deleteAccount("Bearer user", "secret", config, offline)).status, 502);
  const missing = { ...config, serviceRoleKey: undefined };
  assert.equal((await deleteAccount("Bearer user", "secret", missing, request)).status, 502);
});
