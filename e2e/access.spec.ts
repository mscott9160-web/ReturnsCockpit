import { expect, test } from "@playwright/test";
import { anonKey, createUser, password, request } from "./local-supabase.ts";

const rest = "/rest/v1/";

async function workspaceWithTransaction() {
  const owner = await createUser();
  const created = await request(owner.token, "POST", `${rest}workspaces`, {
    name: "Test",
    owner_id: owner.id,
  });
  expect(created.status).toBe(201);
  const workspaceId = created.data[0].id as string;
  const member = { workspace_id: workspaceId, user_id: owner.id, role: "owner" };
  expect((await request(owner.token, "POST", `${rest}workspace_members`, member)).status).toBe(201);
  const deposit = { workspace_id: workspaceId, user_id: owner.id, type: "deposit", amount: 5 };
  expect((await request(owner.token, "POST", `${rest}transactions`, deposit)).status).toBe(201);
  return { owner, workspaceId, deposit };
}

test("other users and anonymous visitors cannot read or change a workspace", async () => {
  const { owner, workspaceId, deposit } = await workspaceWithTransaction();
  const other = await createUser();

  for (const table of ["workspaces", "workspace_members", "transactions"]) {
    const read = await request(other.token, "GET", rest + table);
    expect(read, table).toEqual({ status: 200, data: [] });
    const anonymous = await request(anonKey, "GET", rest + table);
    expect(anonymous.status >= 400 || anonymous.data.length === 0, table).toBe(true);
  }
  const join = { workspace_id: workspaceId, user_id: other.id, role: "owner" };
  expect((await request(other.token, "POST", `${rest}workspace_members`, join)).status).toBe(403);
  const insert = { ...deposit, user_id: other.id };
  expect((await request(other.token, "POST", `${rest}transactions`, insert)).status).toBe(403);
  const remove = `${rest}transactions?workspace_id=eq.${workspaceId}`;
  expect((await request(other.token, "DELETE", remove)).data).toEqual([]);
  expect((await request(owner.token, "GET", `${rest}transactions`)).data).toHaveLength(1);
});

test("quotes need a signed-in user, not just the public key", async () => {
  const quote = (token: string) =>
    request(token, "POST", "/functions/v1/market-data", { symbols: ["AAPL"] });
  expect((await quote(anonKey)).status).toBe(401);
  // The local stack has no provider key, so a signed-in request stops at "not configured".
  const { token } = await createUser();
  const signedIn = await quote(token);
  expect(signedIn.status).toBe(503);
  expect(signedIn.data.error).toContain("not configured");
});

test("an account can be deleted only by its owner with the right password", async () => {
  const { owner, workspaceId, deposit } = await workspaceWithTransaction();
  const other = await workspaceWithTransaction();
  const remove = (token: string, secret: string) =>
    request(token, "POST", "/functions/v1/delete-account", { password: secret });

  expect((await remove(anonKey, password)).status).toBe(401);
  expect((await remove(owner.token, "not-the-password")).status).toBe(403);
  expect((await request(owner.token, "GET", `${rest}transactions`)).data).toHaveLength(1);

  expect((await remove(owner.token, password)).status).toBe(200);
  // The old token still passes the gateway until it expires, so empty results mean the rows are gone.
  for (const table of ["workspaces", "workspace_members", "transactions"])
    expect((await request(owner.token, "GET", rest + table)).data, table).toEqual([]);
  const insert = { ...deposit, workspace_id: workspaceId };
  expect((await request(owner.token, "POST", `${rest}transactions`, insert)).status).not.toBe(201);
  expect((await request(other.owner.token, "GET", `${rest}transactions`)).data).toHaveLength(1);
});

test("an added member sees the workspace but cannot become an owner", async () => {
  const { owner, workspaceId } = await workspaceWithTransaction();
  const member = await createUser();
  const add = { workspace_id: workspaceId, user_id: member.id, role: "member" };
  expect((await request(owner.token, "POST", `${rest}workspace_members`, add)).status).toBe(201);

  expect((await request(member.token, "GET", `${rest}workspaces`)).data).toHaveLength(1);
  expect((await request(member.token, "GET", `${rest}workspace_members`)).data).toHaveLength(1);
  const promote = await request(
    member.token,
    "PATCH",
    `${rest}workspace_members?user_id=eq.${member.id}`,
    { role: "owner" },
  );
  expect(promote.data).toEqual([]);
});
