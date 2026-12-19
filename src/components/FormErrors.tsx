import { useEffect, useRef } from "react";

export function FormErrors({ errors }: { errors: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  // In a short window the errors can be scrolled out of view above the Save button.
  // The braces matter: newer Chrome returns a promise here, which React would treat as a cleanup.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, [errors]);
  if (errors.length === 0) return null;
  return (
    <div className="form-errors" role="alert" ref={ref}>
      {errors.map((error) => (
        <p key={error}>{error}</p>
      ))}
    </div>
  );
}
