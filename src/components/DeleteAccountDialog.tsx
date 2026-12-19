import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { deleteAccount } from "../auth";
import { FormErrors } from "./FormErrors";

export function DeleteAccountDialog({
  onDeleted,
  onClose,
}: {
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const trigger = document.activeElement;
    cancelRef.current?.focus();
    return () => {
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, []);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setErrors([]);
    setBusy(true);
    const result = await deleteAccount(password);
    setBusy(false);
    if (result.error) setErrors([result.error.message]);
    else onDeleted();
  };

  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-account-title"
        aria-describedby="delete-account-description"
      >
        <p className="eyebrow">YOUR ACCOUNT</p>
        <h2 id="delete-account-title">Delete your account?</h2>
        <p id="delete-account-description" className="confirm-copy">
          This permanently deletes your sign-in, transactions, and watchlist. It cannot be undone.
          To keep a copy, cancel and use Export JSON on the Activity page first.
        </p>
        <FormErrors errors={errors} />
        <form onSubmit={submit}>
          <label>
            Your password
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
            />
          </label>
          <div className="confirm-actions">
            <button
              ref={cancelRef}
              className="secondary-button"
              type="button"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </button>
            <button className="danger-button" type="submit" disabled={busy}>
              {busy ? "Deleting..." : "Delete account"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
