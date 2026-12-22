import { useState } from "react";
import { Link } from "react-router-dom";
import { SortButton, type SortDir } from "../SortButton";
import { GolferAvatar } from "../GolferAvatar";
import { BUTTON, CARD, FOCUS } from "../../styles";
import { fmtTournamentName, formatDate, formatOrdinal, formatPoints, tournamentNote } from "../../utils";
import type { LeagueTournamentOut, Pick, League, MyPlayoffPodOut, PlayoffTournamentPickOut } from "../../api/endpoints";

type StatusFilter = "default" | "upcoming" | "all";
type SortField = "date" | "tournament" | "golfer" | "points";

export type OtherPlayoffEntry = {
  status: string;
  picks: { id: string; pod_member_id: number; golfer_id: string; golfer_name: string; golfer_pga_tour_id: string; partner_name: string | null; partner_pga_tour_id: string | null; draft_slot: number; points_earned: number | null; created_at: string }[];
  total_points: number | null;
  is_picks_visible: boolean;
};

export interface PicksTableProps {
  leagueId: string;
  league: League | undefined;
  leagueTournaments: LeagueTournamentOut[];
  isViewingSelf: boolean;
  nextTournament: LeagueTournamentOut | undefined;
  liveTournament: LeagueTournamentOut | undefined;
  hasTeeTimesForNext: boolean;
  picksByTournamentId: Map<string, Pick>;
  playoffTournamentIds: Set<string>;
  playoffPicksByTournamentId: Map<string, PlayoffTournamentPickOut>;
  otherMemberPlayoffMap: Map<string, OtherPlayoffEntry>;
  myPod: MyPlayoffPodOut | undefined;
}

/** What one row says. `points` undefined shows no amount, null a dash. */
interface Row {
  golfers: { pgaTourId: string; name: string }[];
  /** Shown when there is no golfer to name. */
  title?: string;
  points?: number | null;
  note?: string;
  missed?: boolean;
}

function describePlayoff(entry: PlayoffTournamentPickOut | OtherPlayoffEntry | undefined, isViewingSelf: boolean, hasSubmitted: boolean | undefined): Row {
  if (!entry) return { golfers: [], title: isViewingSelf ? "You’re not in this round" : "Not in this round" };
  const golfers = entry.picks.map((p) => ({
    pgaTourId: p.golfer_pga_tour_id,
    name: p.partner_name ? `${p.golfer_name} and ${p.partner_name}` : p.golfer_name,
  }));
  if (entry.status === "drafting" || entry.status === "pending") {
    if (!isViewingSelf) return { golfers: [], title: "Picks hidden" };
    return { golfers: [], title: hasSubmitted ? "Rankings saved" : hasSubmitted === false ? "Rank your golfers" : "No rankings yet" };
  }
  if (entry.status !== "completed") {
    const hidden = "is_picks_visible" in entry && !entry.is_picks_visible;
    return { golfers, title: hidden ? "Picks hidden" : "No golfers assigned" };
  }
  return {
    golfers,
    title: isViewingSelf ? "You didn’t rank any golfers" : "No golfers ranked",
    points: entry.total_points,
    note: golfers.length > 1 ? `${golfers.length} golfers` : golfers.length === 0 ? "Missed week" : undefined,
    missed: golfers.length === 0,
  };
}

export function PicksTable({
  leagueId,
  league,
  leagueTournaments,
  isViewingSelf,
  nextTournament,
  liveTournament,
  hasTeeTimesForNext,
  picksByTournamentId,
  playoffTournamentIds,
  playoffPicksByTournamentId,
  otherMemberPlayoffMap,
  myPod,
}: PicksTableProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("default");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  function handleSort(field: SortField) {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir(field === "points" ? "desc" : field === "date" ? "desc" : "asc");
    }
  }

  const historyRows = [
    ...leagueTournaments
      .filter((t) => {
        if (statusFilter === "upcoming") return t.status === "scheduled";
        if (statusFilter === "all") return true;
        return t.status !== "scheduled" || t.id === nextTournament?.id;
      })
      .map((t) => ({
        key: `t-${t.id}`,
        tournament: t,
        pick: picksByTournamentId.get(t.id) ?? null,
      })),
  ].sort((a, b) => {
    let cmp = 0;
    if (sortField === "date") {
      cmp = a.tournament.start_date.localeCompare(b.tournament.start_date);
    } else if (sortField === "tournament") {
      cmp = a.tournament.name.localeCompare(b.tournament.name);
    } else if (sortField === "golfer") {
      const aName = a.pick?.golfer.name ?? "\uFFFF";
      const bName = b.pick?.golfer.name ?? "\uFFFF";
      cmp = aName.localeCompare(bName);
    } else if (sortField === "points") {
      const penalty = league?.no_pick_penalty ?? 0;
      const noPick = (row: typeof a) =>
        !row.pick && row.tournament.status === "completed" && !row.tournament.scoring_pending ? penalty : (row.pick?.points_earned ?? 0);
      cmp = noPick(a) - noPick(b);
    }
    return sortDir === "asc" ? cmp : -cmp;
  });

  const seasonOver = leagueTournaments.length > 0 && leagueTournaments.every((t) => t.status === "completed");

  function describePick(t: LeagueTournamentOut, pick: Pick | null): Row {
    const final = t.status === "completed" && !t.scoring_pending;
    if (pick) {
      const golfers = [{ pgaTourId: pick.golfer.pga_tour_id, name: pick.golfer.name }];
      const out = { CUT: "Missed cut", MDF: "Missed the final round", WD: "Withdrew", DQ: "Disqualified" }[pick.golfer_status ?? ""];
      const position = pick.position !== null ? `${pick.is_tied ? "T" : ""}${formatOrdinal(pick.position)}` : undefined;
      if (t.status === "scheduled") return { golfers };
      if (!final || pick.points_earned === null) {
        return { golfers, note: out ?? position ?? (t.status === "completed" ? "Waiting for prize money" : undefined) };
      }
      return { golfers, points: pick.points_earned, note: out ?? position };
    }
    // Another member's pick that isn't revealed yet must say so rather than "No pick",
    // which would leak whether they have picked.
    if (!isViewingSelf && (t.id === nextTournament?.id || (t.id === liveTournament?.id && !liveTournament.all_r1_teed_off))) {
      return { golfers: [], title: "Pick hidden" };
    }
    if (t.status === "scheduled" || (t.status === "in_progress" && !t.all_r1_teed_off)) return { golfers: [], title: "No pick yet" };
    return { golfers: [], title: "No pick", points: final ? league?.no_pick_penalty : undefined, note: "Missed week", missed: true };
  }

  const filterTabs = (
    <div className="flex items-center gap-1">
      {(
        [
          ["default", "Recent"],
          ["upcoming", "Upcoming"],
          ["all", "All"],
        ] as [StatusFilter, string][]
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={statusFilter === value}
          onClick={() => setStatusFilter(value)}
          className={`min-h-11 px-4 text-sm font-medium rounded-lg transition-colors ${FOCUS} ${
            statusFilter === value ? "bg-green-800 text-white" : "text-gray-700 hover:bg-gray-200"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  if (historyRows.length === 0) {
    return (
      <div className="space-y-2">
        {/* Keep the tabs so the user can switch back */}
        {statusFilter !== "default" && filterTabs}
        <div className={CARD}>
          {seasonOver || statusFilter === "upcoming" ? (
            <>
              <p className="font-semibold text-gray-900">{seasonOver ? "Season complete" : "Nothing coming up"}</p>
              <p className="mt-1 text-sm text-gray-600">
                {seasonOver
                  ? "Every tournament in this league has been played."
                  : "There’s nothing on the schedule after this week’s tournament."}
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-gray-900">No picks yet</p>
              <p className="mt-1 mb-4 text-sm text-gray-600">Your picks and points will show here.</p>
              <Link to={`/leagues/${leagueId}/pick`} className={BUTTON}>
                Make pick
              </Link>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {filterTabs}

      {/* Sort controls — hide Tournament/Golfer on mobile to save space */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-4">
          <SortButton label="Date" active={sortField === "date"} dir={sortDir} onClick={() => handleSort("date")} />
          <span className="hidden sm:inline">
            <SortButton label="Tournament" active={sortField === "tournament"} dir={sortDir} onClick={() => handleSort("tournament")} />
          </span>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <span className="hidden sm:inline">
            <SortButton label="Golfer" active={sortField === "golfer"} dir={sortDir} onClick={() => handleSort("golfer")} />
          </span>
          <SortButton label="Points" active={sortField === "points"} dir={sortDir} onClick={() => handleSort("points")} />
        </div>
      </div>

      <ul className="space-y-2">
        {historyRows.map(({ key, tournament, pick }) => {
          const isPlayoff = playoffTournamentIds.has(tournament.id);
          const started = tournament.status !== "scheduled";
          const isActiveRound = myPod?.tournament_id === tournament.id;
          const row = isPlayoff
            ? describePlayoff(
                isViewingSelf ? playoffPicksByTournamentId.get(tournament.id) : otherMemberPlayoffMap.get(tournament.id),
                isViewingSelf,
                isActiveRound ? myPod?.has_submitted : undefined,
              )
            : describePick(tournament, pick);
          const href = started || (!isPlayoff && tournament.id === nextTournament?.id && hasTeeTimesForNext)
            ? `/leagues/${leagueId}/tournaments/${tournament.id}`
            : isPlayoff && (playoffPicksByTournamentId.has(tournament.id) || (isActiveRound && myPod?.is_in_playoffs))
            ? `/leagues/${leagueId}/standings?view=bracket`
            : null;

          const note = [tournamentNote(tournament.status, tournament.effective_multiplier), isPlayoff && "Playoff"].filter(Boolean).join(", ");
          const several = row.golfers.length > 1;
          const rowClass = `flex min-h-20 items-center gap-3 sm:gap-4 rounded-lg border bg-white px-4 py-3 ${row.missed ? "border-red-300" : "border-gray-200"}`;
          const content = (
            <>
              {row.golfers.length > 0 ? (
                <div className="flex w-12 shrink-0 flex-col items-center gap-1">
                  {row.golfers.map((g) => (
                    <GolferAvatar key={g.pgaTourId} pgaTourId={g.pgaTourId} name={g.name} className={several ? "size-10" : "size-12"} />
                  ))}
                </div>
              ) : <span className="hidden sm:block size-12 shrink-0" />}
              <div className="min-w-0 flex-1">
                {row.golfers.map((g) => <p key={g.pgaTourId} className="font-semibold text-gray-900">{g.name}</p>)}
                {row.golfers.length === 0 && <p className="font-semibold text-gray-900">{row.title}</p>}
                <p className="text-sm text-gray-700">{fmtTournamentName(tournament.name)}</p>
                <p className="flex flex-wrap gap-x-3 text-sm text-gray-600 tabular-nums">
                  <span>{formatDate(tournament.start_date)}–{formatDate(tournament.end_date)}</span>
                  {note && <span className="font-semibold text-gray-900">{note}</span>}
                </p>
              </div>
              <div className="shrink-0 text-right">
                {row.points !== undefined && (
                  <p className={`text-lg font-bold tabular-nums ${row.points === null || row.points === 0 ? "text-gray-700" : row.points > 0 ? "text-green-800" : "text-red-700"}`}>
                    {formatPoints(row.points)}
                  </p>
                )}
                {row.note && <p className="text-sm text-gray-700 max-w-24 sm:max-w-none">{row.note}</p>}
              </div>
              {href && (
                <svg className="w-4 h-4 text-gray-500 shrink-0" aria-hidden="true" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                </svg>
              )}
            </>
          );

          return (
            <li key={key}>
              {href
                ? <Link to={href} className={`${rowClass} hover:bg-gray-50 transition-colors ${FOCUS}`}>{content}</Link>
                : <div className={rowClass}>{content}</div>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
