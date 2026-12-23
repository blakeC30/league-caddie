/**
 * Skeleton primitives for loading states.
 *
 * Use these to build page-specific skeleton screens that mirror the actual
 * layout. Only SkeletonBlock pulses, and not when the user prefers reduced motion.
 */

import { TABLE, TABLE_HEAD } from "../styles";

/** Generic pulsing block — pass width/height via className. */
export function SkeletonBlock({ className = "" }: { className?: string }) {
  return <div className={`motion-safe:animate-pulse bg-gray-200 rounded-lg ${className}`} />;
}

/** Green header + N striped rows. `cols` holds the width of each column's placeholder, `row` the height of a real row. */
function SkeletonTable({ cols, rows, row }: { cols: string[]; rows: number; row: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className={TABLE}>
        <thead className={TABLE_HEAD}>
          <tr>
            {cols.map((w, i) => (
              <th key={i}><SkeletonBlock className={`h-3 ${w} !bg-white/20`} /></th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rows }, (_, i) => (
            <tr key={i} className={`${row} ${i % 2 !== 0 ? "bg-gray-50" : "bg-white"}`}>
              {cols.map((w, j) => (
                <td key={j}><SkeletonBlock className={`h-4 ${w}`} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** `<TitleStrip />` */
function SkeletonBanner({ className = "rounded-xl sm:px-6" }: { className?: string }) {
  return (
    <div className={`flex flex-col justify-center gap-3 h-[90px] sm:h-[101px] bg-green-800 px-5 ${className}`}>
      <SkeletonBlock className="h-6 w-48 !bg-white/20" />
      <SkeletonBlock className="h-4 w-56 !bg-white/20" />
    </div>
  );
}

/** `<Board />` with a golfer. */
function SkeletonBoard() {
  return (
    <div className="overflow-hidden rounded-xl">
      <SkeletonBanner className="sm:px-8" />
      <div className="border-x border-gray-200 bg-white px-5 sm:px-8 py-5 lg:flex lg:justify-between lg:py-6">
        <div className="flex items-center gap-4.5 sm:gap-7">
          <div className="size-28 sm:size-34 shrink-0 rounded-full bg-gray-200" />
          <div className="space-y-3">
            <SkeletonBlock className="h-4 w-20" />
            <SkeletonBlock className="h-8 w-32 sm:w-56" />
          </div>
        </div>
        <div className="mt-5 flex items-center gap-12 border-t border-gray-200 pt-4 lg:mt-0 lg:border-0 lg:pt-0">
          <SkeletonBlock className="h-13 w-16" />
          <SkeletonBlock className="h-13 w-16" />
        </div>
      </div>
      <div className="h-20 sm:h-18 bg-green-700" />
    </div>
  );
}

/** Skeleton standings table — green header + N placeholder rows. */
export function SkeletonStandingsTable({ rows = 5 }: { rows?: number }) {
  return <SkeletonTable cols={["w-6", "w-28", "w-16 ml-auto"]} row="h-[4.85rem]" rows={rows} />;
}

/** Skeleton for the Dashboard page: header + tournament card + standings. */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      {/* Page header */}
      <SkeletonBlock className="h-7 sm:h-9 w-48" />

      <SkeletonBoard />

      {/* Standings */}
      <div className="space-y-3 pt-2">
        <SkeletonBlock className="h-11 w-36" />
        <SkeletonStandingsTable rows={5} />
      </div>

      {/* Quick links */}
      <div className="flex justify-center gap-2">
        <SkeletonBlock className="h-11 w-32" />
        <SkeletonBlock className="h-11 w-32" />
      </div>
    </div>
  );
}

/** Skeleton for the Standings page: table and the link under it. */
export function LeaderboardSkeleton() {
  return (
    <div className="space-y-4">
      <SkeletonStandingsTable rows={6} />
      <SkeletonBlock className="h-4 w-40 mx-auto" />
    </div>
  );
}

/** Generic page skeleton — used as lazy-load Suspense fallback. */
export function PageSkeleton() {
  return (
    <div className="space-y-6">
      <SkeletonBlock className="h-7 sm:h-9 w-48" />
      <SkeletonBlock className="h-48 w-full rounded-xl" />
      <div className="space-y-3">
        {Array.from({ length: 4 }, (_, i) => (
          <SkeletonBlock key={i} className="h-5 w-full" />
        ))}
      </div>
    </div>
  );
}

/** Skeleton for Roster: header + search + table rows. */
export function RosterSkeleton() {
  return (
    <div className="space-y-6">
      <SkeletonBlock className="h-7 sm:h-9 w-32" />
      <SkeletonBlock className="h-11 w-full sm:w-72" />
      <SkeletonTable cols={["w-28", "w-20", "w-20"]} row="h-25 sm:h-13" rows={8} />
    </div>
  );
}

/** Skeleton for MakePick: header + tournament banner + golfer list. */
export function MakePickSkeleton() {
  return (
    <div className="space-y-6">
      <SkeletonBlock className="h-7 sm:h-9 w-48" />
      <SkeletonBanner />
      <SkeletonBlock className="h-11 w-full" />
      <div className="space-y-2">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 px-4 py-2 bg-white border border-gray-200 rounded-lg">
            <div className="w-12 h-12 rounded-full bg-gray-200 flex-shrink-0" />
            <div className="space-y-1.5 flex-1">
              <SkeletonBlock className="h-4 w-32" />
              <SkeletonBlock className="h-3 w-20" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Skeleton for PlayoffBracket: bracket placeholder. */
export function PlayoffBracketSkeleton() {
  return (
    <div className="space-y-6">
      <SkeletonBlock className="h-7 sm:h-9 w-48" />
      <div className="flex gap-8 overflow-x-auto py-4">
        {Array.from({ length: 3 }, (_, round) => (
          <div key={round} className="flex flex-col gap-4 min-w-[200px]">
            <SkeletonBlock className="h-4 w-20 mx-auto" />
            {Array.from({ length: Math.max(1, 4 >> round) }, (_, pod) => (
              <div key={pod} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                <div className="h-10 bg-green-800" />
                <div className="p-4 space-y-4">
                  <SkeletonBlock className="h-4 w-28" />
                  <SkeletonBlock className="h-4 w-24" />
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Skeleton for TournamentDetail: header + leaderboard table. */
export function TournamentDetailSkeleton() {
  return (
    <div className="space-y-4">
      <SkeletonBanner />
      <SkeletonBlock className="h-11 w-full mb-13" />
      <SkeletonTable cols={["w-6", "w-24", "w-10", "w-8", "w-8", "w-8", "w-8", "w-14"]} row="h-14" rows={12} />
    </div>
  );
}

/** Skeleton for a tournament checkbox list (CreateLeague / ManageLeague schedule). */
export function TournamentListSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          <div className="w-4 h-4 rounded bg-gray-200 flex-shrink-0" />
          <SkeletonBlock className="h-4 w-40" />
          <SkeletonBlock className="h-3 w-24 ml-auto" />
        </div>
      ))}
    </div>
  );
}

/** Skeleton for the member list (ManageLeague members section). */
export function MembersListSkeleton() {
  return (
    <div className="space-y-5">
      {Array.from({ length: 5 }, (_, i) => (
        <SkeletonBlock key={i} className="h-10 w-48" />
      ))}
    </div>
  );
}

/** Skeleton for the MyPicks page: header + season total with its figures + list of picks. */
export function MyPicksSkeleton() {
  return (
    <div className="space-y-6">
      <SkeletonBlock className="h-7 sm:h-9 w-24" />
      <SkeletonBlock className="h-11 w-full sm:w-64" />

      <div className="rounded-xl overflow-hidden">
        <div className="flex flex-col justify-center gap-4 bg-green-800 p-5 sm:p-8">
          <SkeletonBlock className="h-4 w-24 !bg-white/20" />
          <SkeletonBlock className="h-8 sm:h-12 w-48 !bg-white/20" />
          <SkeletonBlock className="h-4 w-40 !bg-white/20" />
        </div>
        <div className="rounded-b-xl border border-t-0 border-gray-200 bg-white px-5 sm:px-8 pt-72 sm:pt-81 pb-5 sm:pb-8 grid grid-cols-2 sm:grid-cols-4 gap-4">
          {Array.from({ length: 4 }, (_, i) => (
            <SkeletonBlock key={i} className="h-10 w-20" />
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-4 min-h-24 rounded-lg border border-gray-200 bg-white px-4 py-3">
            <div className="w-12 h-12 rounded-full bg-gray-200 shrink-0" />
            <SkeletonBlock className="h-10 w-40" />
            <SkeletonBlock className="h-10 w-16 ml-auto" />
          </div>
        ))}
      </div>
    </div>
  );
}
