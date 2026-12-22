import { formatRank } from "../utils";

const MEDALS = ["bg-amber-500", "bg-stone-200", "bg-orange-200"];

/** A rank. The top three get a gold, silver or bronze circle; others are plain, at the same width so columns line up. */
export function Medal({ rank, isTied = false, large = false }: { rank: number; isTied?: boolean; large?: boolean }) {
  return (
    <span
      className={`inline-flex items-center justify-center rounded-full font-bold tabular-nums text-green-950 ${
        large ? "min-w-9 h-9 px-2 text-lg" : "min-w-7 h-7 px-1.5 text-sm"
      } ${MEDALS[rank - 1] ?? ""}`}
    >
      {formatRank(rank, isTied)}
    </span>
  );
}
