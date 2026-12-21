import { useRef } from "react";
import type { ReactNode, RefObject } from "react";
import { FormErrors } from "./FormErrors";
import { useDialog } from "./useDialog";

export function ConfirmDialog({
  title,
  confirmLabel,
  busy,
  errors,
  onConfirm,
  onCancel,
  children,
  fallbackFocusRef,
}: {
  title: string;
  confirmLabel: string;
  busy: boolean;
  errors: string[];
  onConfirm?: () => void; // Omit when the action is not allowed, to show only a Close button.
  onCancel: () => void;
  children: ReactNode;
  fallbackFocusRef?: RefObject<HTMLElement | null>; // Used if focus was not on the opener.
}) {
  const dialogRef = useRef<HTMLElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useDialog({
    dialogRef,
    initialRef: cancelRef,
    fallbackRef: fallbackFocusRef,
    busy,
    onClose: onCancel,
  });
  return (
    <div className="modal-backdrop" role="presentation">
      <section
        ref={dialogRef}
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
