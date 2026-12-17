// The gateway accepts any project key, including the public one, so it does not prove that a user
// is signed in. The auth server does: it answers only for a current user's own token.
export async function signedInUserId(
  authorization: string | null,
  supabaseUrl: string | undefined,
  anonKey: string | undefined,
  request: typeof fetch = fetch,
): Promise<string | null> {
  if (!authorization?.startsWith("Bearer ") || !supabaseUrl || !anonKey) return null;
  try {
    const response = await request(`${supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: authorization, apikey: anonKey },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;
    const user = (await response.json()) as { id?: unknown };
    return typeof user.id === "string" && user.id ? user.id : null;
  } catch {
    return null;
  }
}

// How many of the wanted tickers may be requested now. The limits are in migration 0004. Returns
// null when the limit cannot be checked, and then nothing should be requested.
export async function takeQuoteAllowance(
  userId: string,
  wanted: number,
  supabaseUrl: string | undefined,
  serviceRoleKey: string | undefined,
  request: typeof fetch = fetch,
): Promise<number | null> {
  if (!supabaseUrl || !serviceRoleKey) return null;
  try {
    const response = await request(`${supabaseUrl}/rest/v1/rpc/take_quote_allowance`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ for_user: userId, wanted }),
      signal: AbortSignal.timeout(5000),
    });
    const granted: unknown = response.ok ? await response.json() : null;
    return typeof granted === "number" ? granted : null;
  } catch {
    return null;
  }
}
