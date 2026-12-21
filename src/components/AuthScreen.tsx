import { useState } from "react";
import type { FormEvent } from "react";
import { minPasswordLength, requestPasswordReset, signInWithEmail, signUpWithEmail } from "../auth";
import { Brand } from "./Brand";
import { HelpLink } from "./HelpLink";

type Mode = "sign-in" | "sign-up" | "reset";
const text: Record<Mode, { title: string; copy: string; submit: string }> = {
  "sign-in": {
    title: "Welcome back.",
    copy: "Sign in to continue to your portfolio.",
    submit: "Sign in",
  },
  "sign-up": {
    title: "Create your account.",
    copy: "Start keeping a clear view of your portfolio.",
    submit: "Create account",
  },
  reset: {
    title: "Reset your password.",
    copy: "Enter your email and we will send a link to choose a new password.",
    submit: "Send reset link",
  },
};

export type AuthStatus = { type: "error" | "success"; message: string };

export function AuthScreen({ initialStatus }: { initialStatus: AuthStatus | null }) {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<AuthStatus | null>(initialStatus);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const changeMode = (next: Mode) => {
    setMode(next);
    setStatus(null);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setStatus(null);
    setIsSubmitting(true);
    if (mode === "reset") {
      const reset = await requestPasswordReset(email);
      setIsSubmitting(false);
      // The same message for every address, so this cannot reveal who has an account.
      setStatus(
        reset.error
          ? { type: "error", message: reset.error.message }
          : {
              type: "success",
              message: "If that email has an account, a reset link is on its way.",
            },
      );
      return;
    }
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
        <Brand className="auth-brand" />
        <p className="eyebrow">YOUR PORTFOLIO, CLEARLY</p>
        <h1 id="auth-title">{text[mode].title}</h1>
        <p className="auth-copy">{text[mode].copy}</p>
        <div className="auth-toggle" role="group" aria-label="Authentication mode">
          <button
            type="button"
            className={mode === "sign-in" ? "active" : ""}
            onClick={() => changeMode("sign-in")}
          >
            Sign in
          </button>
          <button
            type="button"
            className={mode === "sign-up" ? "active" : ""}
            onClick={() => changeMode("sign-up")}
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
          {mode !== "reset" && (
            <label>
              Password{mode === "sign-up" && ` (at least ${minPasswordLength} characters)`}
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                minLength={mode === "sign-up" ? minPasswordLength : undefined}
                required
              />
            </label>
          )}
          {mode === "sign-up" && (
            <label className="auth-check">
              <input type="checkbox" required />I am 18 or older and live in the United States.
            </label>
          )}
          {status && (
            <p
              className={`auth-status ${status.type}`}
              role={status.type === "error" ? "alert" : "status"}
            >
              {status.message}
            </p>
          )}
          <button className="primary-button auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Working..." : text[mode].submit}
          </button>
          {mode === "sign-in" && (
            <button className="auth-link" type="button" onClick={() => changeMode("reset")}>
              Forgot your password?
            </button>
          )}
        </form>
        <p className="auth-help">
          <HelpLink />
        </p>
      </section>
    </main>
  );
}
