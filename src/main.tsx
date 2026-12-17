import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import App from "./App.tsx";
import { CrashBoundary } from "./components/CrashScreen.tsx";
import { startErrorReporting } from "./errorReporting.ts";

void startErrorReporting(import.meta.env.VITE_SENTRY_DSN, import.meta.env.MODE);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CrashBoundary>
      <App />
    </CrashBoundary>
  </StrictMode>,
);
