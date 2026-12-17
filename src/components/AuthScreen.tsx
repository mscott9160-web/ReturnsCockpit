import { useState } from "react";
import type { FormEvent } from "react";
import { signInWithEmail, signUpWithEmail } from "../auth";

export function AuthScreen({ initialError = "" }: { initialError?: string }) {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<{ type: "error" | "success"; message: string } | null>(
    initialError ? { type: "error", message: initialError } : null,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus(null);
    setIsSubmitting(true);
    const result =
      mode === "sign-in"
        ? await signInWithEmail(email, password)
        : await signUpWithEmail(email, password);
    setIsSubmitting(false);
    if (result.error) {
      setStatus({ type: "error", message: result.error.message });
      return;
    }
    if (mode === "sign-up" && !result.data.session)
      setStatus({
        type: "success",
        message: "Account created. Check your email to confirm your account.",
      });
  };

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="brand auth-brand">
          <span className="brand-mark">R</span>
          <span>
            returns<span className="brand-accent">/</span>cockpit
          </span>
        </div>
        <p className="eyebrow">YOUR PORTFOLIO, CLEARLY</p>
        <h1 id="auth-title">{mode === "sign-in" ? "Welcome back." : "Create your account."}</h1>
        <p className="auth-copy">
          {mode === "sign-in"
            ? "Sign in to continue to your returns cockpit."
            : "Start keeping a clear view of your portfolio."}
        </p>
        <div className="auth-toggle" role="group" aria-label="Authentication mode">
          <button
            type="button"
            className={mode === "sign-in" ? "active" : ""}
            onClick={() => {
              setMode("sign-in");
              setStatus(null);
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            className={mode === "sign-up" ? "active" : ""}
            onClick={() => {
              setMode("sign-up");
              setStatus(null);
            }}
          >
            Sign up
          </button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
              minLength={6}
              required
            />
          </label>
          {status && (
            <p
              className={`auth-status ${status.type}`}
              role={status.type === "error" ? "alert" : "status"}
            >
              {status.message}
            </p>
          )}
          <button className="primary-button auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Working..." : mode === "sign-in" ? "Sign in" : "Create account"}
          </button>
        </form>
      </section>
    </main>
  );
}
