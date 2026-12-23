interface TitleStripProps {
  name: string;
  /** "Live" or "Final". */
  status?: string;
  /** Short facts with a thin line between: dates, purse, points. */
  details?: string[];
  /** The heading level of `name`. */
  as?: "h1" | "h2";
  className?: string;
}

/** The green strip that names a tournament or season. On its own, or on top of a `<Board />`. `tournamentTitle()` in utils.ts fills it in. */
export function TitleStrip({ name, status, details = [], as: Name = "h2", className = "" }: TitleStripProps) {
  return (
    <div className={`bg-green-800 px-5 py-4 sm:py-4.5 text-white ${className}`}>
      <div className="flex items-baseline justify-between gap-4">
        <Name className="min-w-0 break-words text-2xl sm:text-[1.75rem] font-bold leading-tight">{name}</Name>
        {status && <p className="shrink-0 font-display text-lg leading-tight font-bold">{status}</p>}
      </div>
      {details.length > 0 && (
        // The line before the first item of each row sits outside this box, so no row starts with one
        <div className="mt-1.5 overflow-hidden">
          <ul className="-ml-[14px] sm:-ml-[21px] flex flex-wrap gap-y-1 text-sm sm:text-base tabular-nums">
            {details.map((x) => (
              <li key={x} className="border-l border-white/40 px-[13px] sm:px-5">{x}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
