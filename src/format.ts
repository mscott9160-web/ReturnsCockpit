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
export const signedMoney = (value: number) => `${value >= 0 ? "+" : "-"}${money(Math.abs(value))}`;
export const moneyOrUnavailable = (value: number | null) =>
  value === null ? "Unavailable" : money(value);
export const signedMoneyOrUnavailable = (value: number | null) =>
  value === null ? "Unavailable" : signedMoney(value);
export const gainClass = (value: number | null) =>
  value === null ? undefined : value >= 0 ? "positive-text" : "negative-text";
export const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
