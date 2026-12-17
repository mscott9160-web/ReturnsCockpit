import { randomUUID } from "node:crypto";

// playwright.config.ts refuses any URL that is not local.
const url = process.env.E2E_SUPABASE_URL ?? "";
export const anonKey = process.env.E2E_SUPABASE_ANON_KEY ?? "";
export const password = "local-test-only";

export async function request(token: string, method: string, path: string, body?: object) {
  const response = await fetch(url + path, {
    method,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, data: (await response.json().catch(() => null)) as any };
}

export async function createUser() {
  const email = `${randomUUID()}@example.com`;
  const { status, data } = await request(anonKey, "POST", "/auth/v1/signup", { email, password });
  if (status !== 200) throw new Error(`Local sign-up failed with status ${status}.`);
  return { email, token: data.access_token as string, id: data.user.id as string };
}
