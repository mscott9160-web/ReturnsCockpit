export function Brand({ className = "" }: { className?: string }) {
  return (
    <div className={`brand ${className}`} role="img" aria-label="Foliorecap">
      <img className="brand-mark" src="/favicon.svg" alt="" />
      <span>
        folio<span className="brand-accent">/</span>recap
      </span>
    </div>
  );
}
