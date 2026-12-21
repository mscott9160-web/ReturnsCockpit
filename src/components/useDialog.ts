import { useEffect } from "react";
import type { RefObject } from "react";

const focusable =
  'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

// Shared dialog keyboard rules: focus starts on `initialRef`, Escape closes unless busy, Tab and
// Shift+Tab stay inside the dialog, and focus returns to the opener when the dialog closes.
// Clicking outside does nothing, so typing is never lost by a stray click.
export function useDialog({
  dialogRef,
  initialRef,
  fallbackRef,
  busy,
  onClose,
}: {
  dialogRef: RefObject<HTMLElement | null>;
  initialRef: RefObject<HTMLElement | null>;
  fallbackRef?: RefObject<HTMLElement | null>; // Used if the opener is gone.
  busy: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    const opener = document.activeElement;
    const fallback = fallbackRef?.current;
    initialRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected)
        opener.focus();
      else fallback?.focus();
    };
  }, [initialRef, fallbackRef]);
  // Saving disables the buttons, which drops focus to the page. Bring it back when saving ends.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!busy && dialog && !dialog.contains(document.activeElement)) initialRef.current?.focus();
  }, [busy, dialogRef, initialRef]);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        if (!busy) onClose();
        return;
      }
      const dialog = dialogRef.current;
      if (event.key !== "Tab" || !dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>(focusable)].filter(
        (item) => item.getClientRects().length > 0,
      );
      const active = document.activeElement;
      if (!items.length) event.preventDefault();
      else if (!dialog.contains(active)) {
        event.preventDefault();
        items[event.shiftKey ? items.length - 1 : 0].focus();
      } else if (event.shiftKey && active === items[0]) {
        event.preventDefault();
        items[items.length - 1].focus();
      } else if (!event.shiftKey && active === items[items.length - 1]) {
        event.preventDefault();
        items[0].focus();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose, dialogRef]);
}
