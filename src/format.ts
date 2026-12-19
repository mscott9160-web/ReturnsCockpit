export const names: Record<string, string> = {
  NVDA: "NVIDIA Corporation",
  AAPL: "Apple Inc.",
  MSFT: "Microsoft Corporation",
  AMZN: "Amazon.com Inc.",
  TSLA: "Tesla, Inc.",
  GOOGL: "Alphabet Inc. (Google)",
  V: "Visa Inc.",
};
export const colors: Record<string, string> = {
  NVDA: "#78b9a4",
  AAPL: "#e87c62",
  MSFT: "#6d95c8",
  AMZN: "#e4b56b",
};

export const money = (value: number) =>
  `${value < 0 ? "-" : ""}$${Math.abs(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
// Compares whole cents, so leftover rounding never reads as a gain or a loss.
// -1, 0, or 1. Amounts that round to $0.00 count as zero.
export const direction = (value: number) => Math.sign(Math.round(value * 100));
export const signSymbol = (value: number) => ["-", "", "+"][direction(value) + 1];
export const totalReturnLabel = (value: number) =>
  ["total loss", "no change", "total gain"][direction(value) + 1];
export const signedMoney = (value: number) => `${signSymbol(value)}${money(Math.abs(value))}`;
export const moneyOrUnavailable = (value: number | null) =>
  value === null ? "Unavailable" : money(value);
export const signedMoneyOrUnavailable = (value: number | null) =>
  value === null ? "Unavailable" : signedMoney(value);
export const gainClass = (value: number | null) =>
  value === null ? undefined : ["negative-text", undefined, "positive-text"][direction(value) + 1];
export const greeting = (now = new Date()) => {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return "Good morning.";
  return hour >= 12 && hour < 17 ? "Good afternoon." : "Good evening.";
};
// Up to two letters from the part of the email before the @. "D" marks the local demo.
export const initials = (email: string | undefined) => {
  if (!email) return "D";
  const parts = email.split("@")[0].match(/[a-z]+/gi) ?? ["?"];
  return parts
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
};
// Share counts can be fractions after a reverse split.
export const shareCount = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 6 });
export const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
