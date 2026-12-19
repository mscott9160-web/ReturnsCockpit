import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

// playwright.config.ts refuses any URL that is not local.
const url = process.env.E2E_SUPABASE_URL ?? "";
export const anonKey = process.env.E2E_SUPABASE_ANON_KEY ?? "";
// The local stack's own key. It opens nothing outside this computer.
export const serviceRoleKey = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY ?? "";
export const password = "local-test-only";

export async function request(token: string, method: string, path: string, body?: object) {
  const apikey = token === serviceRoleKey ? serviceRoleKey : anonKey;
  const response = await fetch(url + path, {
    method,
    headers: {
      apikey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, data: (await response.json().catch(() => null)) as any };
}

// Reads the newest message from the local test inbox. No real email is sent.
export async function emailLink(address: string): Promise<string> {
  const inbox = process.env.E2E_MAILPIT_URL ?? "";
  for (let attempt = 0; attempt < 40; attempt++) {
    const found = await fetch(
      `${inbox}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`,
    );
    const { messages } = (await found.json()) as { messages: { ID: string }[] };
    if (messages.length > 0) {
      const message = await fetch(`${inbox}/api/v1/message/${messages[0].ID}`);
      const { HTML } = (await message.json()) as { HTML: string };
      const link = HTML.match(/href="([^"]*\/verify[^"]*)"/)?.[1];
      if (link) return link.replaceAll("&amp;", "&");
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("No email arrived in the local inbox.");
}

// The label is hidden on phones, but always present.
export const expectSignedIn = (page: Page) =>
  expect(page.locator(".workspace-status")).toHaveText("Signed in workspace");

export async function signIn(page: Page, email: string, secret = password) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(secret);
  await page.locator(".auth-submit").click();
  await expectSignedIn(page);
}

export async function createUser() {
  const email = `${randomUUID()}@example.com`;
  const { status, data } = await request(anonKey, "POST", "/auth/v1/signup", { email, password });
  if (status !== 200) throw new Error(`Local sign-up failed with status ${status}.`);
  return { email, token: data.access_token as string, id: data.user.id as string };
}
