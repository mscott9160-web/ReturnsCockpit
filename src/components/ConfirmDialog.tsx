import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import { FormErrors } from "./FormErrors";

export function ConfirmDialog({
  title,
  confirmLabel,
  busy,
  errors,
  onConfirm,
  onCancel,
  children,
}: {
  title: string;
  confirmLabel: string;
  busy: boolean;
  errors: string[];
  onConfirm?: () => void; // Omit when the action is not allowed, to show only a Close button.
  onCancel: () => void;
  children: ReactNode;
}) {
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
      if (event.key === "Escape" && !busy) onCancel();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onCancel]);
  return (
    <div className="modal-backdrop" role="presentation">
      <section
        className="modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-description"
      >
        <p className="eyebrow">PORTFOLIO LEDGER</p>
        <h2 id="confirm-title">{title}</h2>
        <p id="confirm-description" className="confirm-copy">
          {children}
        </p>
        <FormErrors errors={errors} />
        <div className="confirm-actions">
          <button
            ref={cancelRef}
            className="secondary-button"
            type="button"
            onClick={onCancel}
            disabled={busy}
          >
            {onConfirm ? "Cancel" : "Close"}
          </button>
          {onConfirm && (
            <button className="danger-button" type="button" onClick={onConfirm} disabled={busy}>
              {busy ? "Saving..." : confirmLabel}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
