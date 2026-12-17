// The gateway accepts any project key, including the public one, so it does not prove that a user
// is signed in. The auth server does: it answers only for a current user's own token.
export async function isSignedIn(
  authorization: string | null,
  supabaseUrl: string | undefined,
  anonKey: string | undefined,
  request: typeof fetch = fetch,
): Promise<boolean> {
  if (!authorization?.startsWith("Bearer ") || !supabaseUrl || !anonKey) return false;
  try {
    const response = await request(`${supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: authorization, apikey: anonKey },
      signal: AbortSignal.timeout(5000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
