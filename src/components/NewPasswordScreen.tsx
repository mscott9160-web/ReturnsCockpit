import { useState } from "react";
import type { FormEvent } from "react";
import { minPasswordLength, signOut, updatePassword } from "../auth";

export function NewPasswordScreen({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    const result = await updatePassword(password);
    setIsSubmitting(false);
    if (result.error) setError(result.error.message);
    else onDone();
  };
  const cancel = async () => {
    const result = await signOut();
    if (result.error) setError(result.error.message);
    else onDone();
  };

  return (
    <main className="auth-shell">
      <section className="auth-card" aria-labelledby="new-password-title">
        <p className="eyebrow">ACCOUNT RECOVERY</p>
        <h1 id="new-password-title">Choose a new password.</h1>
        <p className="auth-copy">Your portfolio opens once the new password is saved.</p>
        <form className="auth-form" onSubmit={submit}>
          <label>
            New password (at least {minPasswordLength} characters)
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={minPasswordLength}
              required
            />
          </label>
          {error && (
            <p className="auth-status error" role="alert">
              {error}
            </p>
          )}
          <button className="primary-button auth-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Saving..." : "Save new password"}
          </button>
          <button className="auth-link" type="button" onClick={cancel} disabled={isSubmitting}>
            Cancel and sign out
          </button>
        </form>
      </section>
    </main>
  );
}
