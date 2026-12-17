export type DeleteResult = { status: number; error: string | null };
export type DeleteConfig = {
  supabaseUrl: string | undefined;
  anonKey: string | undefined;
  serviceRoleKey: string | undefined;
};

const failed: DeleteResult = {
  status: 502,
  error: "Your account could not be deleted. Nothing was removed. Try again in a minute.",
};

// Deletes only the caller's own account, and only after checking their password again. Foreign
// keys in the migrations then remove the profile, workspaces, transactions, and watchlists.
export async function deleteAccount(
  authorization: string | null,
  password: unknown,
  { supabaseUrl, anonKey, serviceRoleKey }: DeleteConfig,
  request: typeof fetch = fetch,
): Promise<DeleteResult> {
  if (!supabaseUrl || !anonKey || !serviceRoleKey) return failed;
  if (!authorization?.startsWith("Bearer "))
    return { status: 401, error: "Sign in to delete your account." };
  if (typeof password !== "string" || !password)
    return { status: 400, error: "Enter your password." };

  const call = (path: string, init: RequestInit) =>
    request(`${supabaseUrl}/auth/v1/${path}`, { ...init, signal: AbortSignal.timeout(10_000) });
  try {
    const current = await call("user", {
      headers: { Authorization: authorization, apikey: anonKey },
    });
    if (!current.ok) return { status: 401, error: "Sign in to delete your account." };
    const user = (await current.json()) as { id?: string; email?: string };
    if (!user.id || !user.email) return failed;

    const check = await call("token?grant_type=password", {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: user.email, password }),
    });
    if (check.status === 400) return { status: 403, error: "That password is not correct." };
    if (check.status === 429)
      return { status: 429, error: "Too many attempts. Wait a few minutes and try again." };
    if (!check.ok) return failed;
    const verified = (await check.json()) as { user?: { id?: string } };
    if (verified.user?.id !== user.id) return failed;

    const removed = await call(`admin/users/${encodeURIComponent(user.id)}`, {
      method: "DELETE",
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}` },
    });
    return removed.ok ? { status: 200, error: null } : failed;
  } catch {
    return {
      status: 502,
      error: "We could not confirm that your account was deleted. Sign in again to check.",
    };
  }
}
