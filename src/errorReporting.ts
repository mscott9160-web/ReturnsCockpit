// Sends crash reports to Sentry when VITE_SENTRY_DSN is set. Nothing is sent otherwise. Reports must
// not identify a person or reveal their portfolio, so scrubEvent removes anything that could.
import type { ErrorEvent } from "@sentry/react";

const patterns: [RegExp, string][] = [
  [/[^\s@"'<>()]+@[^\s@"'<>()]+\.[a-z]{2,}/gi, "[email]"],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[id]"],
  [/[?#][^\s"']*/g, "?[removed]"],
  [/\b[A-Z]{1,5}(?:\.[A-Z])?\b/g, "[symbol]"],
  [/\d[\d,.]*/g, "[number]"],
];

export function redact(text: string): string {
  return patterns.reduce(
    (value, [pattern, replacement]) => value.replace(pattern, replacement),
    text,
  );
}

// Keeps only the error's type, redacted message, code location, browser, and page path.
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  const url = event.request?.url;
  return {
    ...event,
    user: undefined,
    breadcrumbs: undefined,
    extra: undefined,
    tags: undefined,
    message: event.message && redact(event.message),
    request: url ? { url: url.replace(/[?#].*$/, "") } : undefined,
    exception: event.exception && {
      values: event.exception.values?.map((value) => ({
        ...value,
        value: value.value && redact(value.value),
      })),
    },
  };
}

type Reporter = (error: unknown) => void;
let report: Reporter | null = null;
const waiting: unknown[] = [];

export function reportError(error: unknown) {
  if (report) report(error);
  else if (waiting.length < 10) waiting.push(error);
}

// The SDK is loaded only when reporting is configured, so the demo downloads nothing extra.
export async function startErrorReporting(dsn: string | undefined, environment: string) {
  if (!dsn) return;
  const Sentry = await import("@sentry/react");
  Sentry.init({
    dsn,
    environment,
    // Each of these defaults to on.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    // Breadcrumbs record clicks, console output, and requests, which can include portfolio data.
    integrations: (defaults) =>
      defaults.filter(
        (integration) => !["Breadcrumbs", "BrowserSession"].includes(integration.name),
      ),
    beforeSend: scrubEvent,
  });
  report = (error) => Sentry.captureException(error);
  waiting.splice(0).forEach(report);
}
