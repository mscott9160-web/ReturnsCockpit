import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { CrashBoundary } from "./components/CrashScreen.tsx";
import { startErrorReporting } from "./errorReporting.ts";

void startErrorReporting(import.meta.env.VITE_SENTRY_DSN, import.meta.env.MODE);

// Safari does not focus a button when it is clicked, so dialogs could not return focus to it.
// Capturing on the document runs this before React opens the dialog.
document.addEventListener(
  "click",
  ({ target }) => {
    if (target instanceof Element) target.closest("button")?.focus({ preventScroll: true });
  },
  true,
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CrashBoundary>
      <App />
    </CrashBoundary>
  </StrictMode>,
);
