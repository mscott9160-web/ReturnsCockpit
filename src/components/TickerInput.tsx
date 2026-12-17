import { useId } from "react";
import type { InputHTMLAttributes } from "react";
import { names } from "../format";

// A text input with browser suggestions, matched by ticker or company name.
export function TickerInput({
  symbols,
  ...input
}: { symbols: string[] } & InputHTMLAttributes<HTMLInputElement>) {
  const listId = useId();
  return (
    <>
      <input {...input} list={listId} autoComplete="off" />
      <datalist id={listId}>
        {symbols.map((symbol) => (
          <option key={symbol} value={symbol}>
            {names[symbol]}
          </option>
        ))}
      </datalist>
    </>
  );
}
