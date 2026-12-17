import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "./supabase.ts";

export type AuthResult<T> = {
  data: T;
  error: Error | null;
};

const notConfigured = <T>(data: T): AuthResult<T> => ({
  data,
  error: new Error("Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY."),
});

// Applies when a password is chosen, not at sign-in, so older passwords still work. The hosted
// project has its own setting, which must match.
export const minPasswordLength = 10;

export const getCurrentSession = async (): Promise<AuthResult<{ session: Session | null }>> => {
  if (!isSupabaseConfigured || !supabase) return notConfigured({ session: null });

  const { data, error } = await supabase.auth.getSession();
  return { data, error };
};

export const signInWithEmail = async (
  email: string,
  password: string,
): Promise<AuthResult<{ user: User | null; session: Session | null }>> => {
  if (!isSupabaseConfigured || !supabase) return notConfigured({ user: null, session: null });

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  return { data, error };
};

export const signUpWithEmail = async (
  email: string,
  password: string,
): Promise<AuthResult<{ user: User | null; session: Session | null }>> => {
  if (!isSupabaseConfigured || !supabase) return notConfigured({ user: null, session: null });

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: window.location.origin,
      // The form requires the age and country confirmation before this can run.
      data: { eligibility_confirmed_at: new Date().toISOString() },
    },
  });
  return { data, error };
};

export const requestPasswordReset = async (email: string): Promise<AuthResult<null>> => {
  if (!isSupabaseConfigured || !supabase) return notConfigured(null);

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin,
  });
  return { data: null, error };
};

export const updatePassword = async (password: string): Promise<AuthResult<null>> => {
  if (!isSupabaseConfigured || !supabase) return notConfigured(null);

  const { error } = await supabase.auth.updateUser({ password });
  return { data: null, error };
};

export const deleteAccount = async (password: string): Promise<AuthResult<null>> => {
  if (!isSupabaseConfigured || !supabase) return notConfigured(null);

  const { error } = await supabase.functions.invoke("delete-account", { body: { password } });
  if (!error) {
    // The account is gone, so only this browser's copy of the session is left to clear.
    await supabase.auth.signOut({ scope: "local" });
    return { data: null, error: null };
  }
  const response: unknown = error.context;
  const body = response instanceof Response ? await response.json().catch(() => null) : null;
  const message = typeof body?.error === "string" ? body.error : "";
  return {
    data: null,
    error: new Error(
      message || "We could not confirm that your account was deleted. Sign in again to check.",
    ),
  };
};

// Links in account emails return to the app with their result after the # in the address.
export const readAuthLink = (hash: string): { recovery: boolean; error: string } => {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  if (params.has("error"))
    return {
      recovery: false,
      error:
        params.get("error_code") === "otp_expired"
          ? "This email link has expired or was already used. Request a new one."
          : "This email link could not be used. Request a new one.",
    };
  return { recovery: params.get("type") === "recovery", error: "" };
};

export const signOut = async (): Promise<AuthResult<null>> => {
  if (!isSupabaseConfigured || !supabase) return notConfigured(null);

  const { error } = await supabase.auth.signOut();
  return { data: null, error };
};
