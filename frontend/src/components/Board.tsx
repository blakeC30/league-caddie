import type { ReactNode } from "react";
import { STATUS } from "../styles";

/**
 * Two halves, stacked on phones: the tournament, then the member's own status in the color of `tone` (STATUS in styles.ts).
 * Without `children` the tournament half fills the board.
 */
export function Board({ tournament, tone = "rest", photo, children }: {
  tournament: ReactNode;
  tone?: keyof typeof STATUS;
  /** At the right: the golfer in this tournament (`<GolferAvatar className="size-28 sm:size-36" />`) or a `<Trophy place={1} />`. */
  photo?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className={`grid overflow-hidden rounded-xl ${children ? "md:grid-cols-2" : ""}`}>
      <div className="min-w-0 flex flex-col justify-center bg-green-800 p-5 sm:p-8 text-white break-words">{tournament}</div>
      {children && (
        <div className={`min-w-0 min-h-52 flex items-center gap-4 px-5 sm:px-8 ${STATUS[tone].panel}`}>
          <div className="min-w-0 flex-1 py-6 break-words">{children}</div>
          {photo}
        </div>
      )}
    </div>
  );
}
