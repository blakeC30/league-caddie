const COLORS = { 1: "text-amber-500", 2: "text-gray-400", 3: "text-amber-700" };

/** A gold, silver or bronze trophy in a white circle, for a top-three finish. Decorative: say the place in the text. `className` sets the size. */
export function Trophy({ place, className = "size-20" }: { place: 1 | 2 | 3; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-white ${COLORS[place]} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 48 48" className="w-3/5 h-3/5">
        <path fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" d="M14 11H7v4c0 6 4 9.5 9.5 10M34 11h7v4c0 6-4 9.5-9.5 10" />
        <path fill="currentColor" d="M13 6h22v13c0 7-4.5 12-11 12s-11-5-11-12zM22 30h4v6h-4zM17 36h14v2.5H17zM14 38.5h20V43H14z" />
      </svg>
    </span>
  );
}
