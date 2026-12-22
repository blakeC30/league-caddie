/**
 * LeagueCard — one league on the Leagues page: its name, your points and rank, then this week.
 *
 * The bottom strip says what this week needs from you. Its colors come from STATUS in styles.ts.
 */

import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { LeagueSummary, LeagueSummaryPlayoffPick } from "../api/endpoints";
import { FOCUS_ON_GREEN, STATUS } from "../styles";
import { fmtTournamentName, formatDate, formatOrdinal, formatPoints, formatPurse, formatRank, theTournament, tournamentNote } from "../utils";
import { GolferAvatar } from "./GolferAvatar";
import { Trophy } from "./Trophy";

interface Strip {
  status: keyof typeof STATUS;
  title: string;
  line?: string;
  note?: string;
  /** Photo, amount, button or trophy. */
  right?: ReactNode;
  canChange?: boolean;
}

/** "Scheffler", or "Fowler / Rose" for a team. */
function lastNames(pick: LeagueSummaryPlayoffPick): string {
  return [pick.golfer_name, pick.partner_name]
    .filter((n) => n !== null)
    .map((n) => n.replace(/^.*?\s(?=\S+(\s(Jr\.?|Sr\.?|I{2,3}|IV))?$)/, ""))
    .join(" / ");
}

export function LeagueCard({ summary, needsPick }: { summary: LeagueSummary; needsPick: boolean }) {
  const { current_tournament: current, my_pick: pick, my_playoff_picks: playoffPicks, playoff_champion_name: champion, rank } = summary;
  const pickUrl = `/leagues/${summary.league_id}/pick`;
  const points = formatPoints(summary.total_points ?? 0);

  function strip(): Strip {
    if (!current) {
      if (summary.results_pending || (summary.has_playoffs && !champion)) {
        return { status: "soon", title: "Results aren't final yet", line: "Your finish shows here once every tournament is scored." };
      }
      if (rank === null) return { status: "soon", title: "No upcoming tournaments" };
      const place = `${summary.is_tied ? "tied for " : ""}${formatOrdinal(rank)} of ${summary.member_count} in the regular season`;
      const placeLine = place.replace(/^t/, "T");
      if (summary.playoff_result === "champion") {
        return { status: "won", title: "You won the playoffs!", line: placeLine, right: <Trophy place={1} /> };
      }
      if (summary.playoff_result === "runner_up") {
        return { status: "over", title: "2nd in the playoffs", line: placeLine, right: <Trophy place={2} /> };
      }
      if (champion) return { status: "over", title: `${champion} won the playoffs`, line: `You finished ${place}` };
      const won = rank === 1 && !summary.is_tied;
      return {
        status: won ? "won" : "over",
        title: won ? "You won!" : `You ${summary.is_tied ? "tied for" : "finished"} ${formatOrdinal(rank)}`,
        line: `Out of ${summary.member_count} ${summary.member_count === 1 ? "member" : "members"} this season`,
        right: (rank === 1 || rank === 2 || rank === 3) && <Trophy place={rank} />,
      };
    }

    const name = fmtTournamentName(current.name);
    const note = tournamentNote(current.status, current.effective_multiplier);
    const purse = formatPurse(current.purse_usd);
    const scheduled = current.status === "scheduled";

    if (summary.playoff_scoring_pending) {
      const pending = summary.scoring_pending_tournament_name;
      return {
        status: "soon",
        title: "Playoffs are next",
        line: `The bracket is set once the ${pending ? `prize money from ${theTournament(pending)}` : "season's prize money"} is official.`,
      };
    }
    if (summary.is_playoff_week && !summary.is_in_playoffs) {
      const round = summary.playoff_round_name?.replace(/(semi|quarter)final$/i, "$&s");
      return { status: "soon", title: "You're not in this round", line: [round, name].filter(Boolean).join(", "), note };
    }
    if (summary.is_playoff_week) {
      const opponents = summary.playoff_opponents ?? [];
      const against = opponents.length > 1 ? `${opponents.length} others` : opponents[0];
      const match = {
        line: summary.playoff_round_name ? `${summary.playoff_round_name}${against ? ` against ${against}` : ""}` : name,
        note: scheduled && summary.playoff_round_name ? [name, note].filter(Boolean).join(", ") : note,
      };
      const saved = summary.playoff_rankings_saved;
      if (playoffPicks.length > 0) {
        const names = playoffPicks.map(lastNames);
        return {
          ...match,
          status: "golfer",
          title: names.length === 1
            ? [playoffPicks[0].golfer_name, playoffPicks[0].partner_name].filter(Boolean).join(" / ")
            : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`,
          right: playoffPicks.length <= 2 && (
            <span className="flex shrink-0 gap-2">
              {playoffPicks.map((p) => (
                <GolferAvatar key={p.golfer_name} pgaTourId={p.golfer_pga_tour_id} name={p.golfer_name} className={playoffPicks.length === 1 ? "size-20" : "size-16"} />
              ))}
            </span>
          ),
        };
      }
      if (scheduled && summary.pick_window_open) {
        return {
          ...match,
          status: "act",
          title: saved ? "Rankings saved" : "Rank your golfers",
          right: (
            <Link to={pickUrl} aria-label={saved ? "Change rankings" : "Rank golfers"} className={`${STATUS.act.button} relative`}>
              {saved ? "Change" : "Rank"}
            </Link>
          ),
        };
      }
      // Golfers are handed out shortly after the tournament starts, so saved rankings can wait for them.
      if (!scheduled) {
        return { ...match, status: "missed", title: saved === false ? "You didn't rank any golfers" : saved ? "Rankings saved" : "Playoff week" };
      }
    }
    if (pick) {
      return {
        status: "golfer",
        title: pick.golfer_name,
        line: scheduled ? `Your ${name} pick` : name,
        note,
        right: <GolferAvatar pgaTourId={pick.golfer_pga_tour_id} name={pick.golfer_name} className="size-20" />,
        canChange: summary.pick_window_open && !pick.is_locked,
      };
    }
    if (needsPick) {
      return {
        status: "act",
        title: "Who's your pick?",
        line: purse ? `${name}, ${purse} purse` : name,
        note,
        right: (
          <Link to={pickUrl} className={`${STATUS.act.button} relative`}>
            Make pick
          </Link>
        ),
      };
    }
    if (scheduled) {
      return {
        status: "soon",
        title: `${name} is next`,
        line: summary.preceding_tournament_name
          ? `Picks open after ${theTournament(summary.preceding_tournament_name)}`
          : `Starts ${formatDate(current.start_date)}`,
      };
    }
    const penalty = summary.no_pick_penalty;
    return {
      status: "missed",
      title: "You missed this one",
      line: penalty === 0 ? `${name}, no points this week` : name,
      note,
      right: !!penalty && <p className="shrink-0 font-display text-2xl font-bold tabular-nums">{formatPoints(penalty, false)}</p>,
    };
  }

  const { status, title, line, note, right, canChange } = strip();

  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl bg-white shadow-md has-[h2_a:focus-visible]:outline-2 has-[h2_a:focus-visible]:outline-offset-2 has-[h2_a:focus-visible]:outline-green-800">
      <div className="flex flex-1 items-center bg-green-800 px-5 py-5 transition-colors group-hover:bg-green-900">
        <h2 className="min-w-0 line-clamp-2 break-words text-xl font-bold leading-tight text-white">
          {/* The ::after covers the card, so all of it opens the league. */}
          <Link to={`/leagues/${summary.league_id}`} className="outline-none after:absolute after:inset-0">{summary.league_name}</Link>
        </h2>
      </div>

      <div className="flex items-end justify-between gap-3 px-5 py-4 text-gray-900">
        <p>
          <span className="block text-sm text-gray-600">Points</span>
          <span className="font-display text-3xl font-bold tabular-nums">{points}</span>
        </p>
        {rank !== null ? (
          <p className="text-right">
            <span className="block text-sm text-gray-600">Rank</span>
            <span className="font-display text-3xl font-bold">{summary.is_tied ? formatRank(rank, true) : formatOrdinal(rank)}</span>
            <span className="ml-0.5 text-sm text-gray-600"> of {summary.member_count}</span>
          </p>
        ) : summary.member_count > 0 && (
          <p className="text-sm text-gray-600">{summary.member_count} {summary.member_count === 1 ? "member" : "members"}</p>
        )}
      </div>

      <div className={`flex min-h-28 items-center gap-3 px-5 ${STATUS[status].panel}`}>
        <div className="min-w-0 flex-1 py-4">
          <p className="break-words font-display text-lg font-bold leading-tight">{title}</p>
          {line && <p className="mt-1 break-words text-sm">{line}</p>}
          {(note || canChange) && (
            <p className="flex flex-wrap gap-x-3 text-sm font-semibold">
              {note}
              {canChange && (
                <Link to={pickUrl} className={`relative -my-3 py-3 underline underline-offset-4 rounded-lg ${FOCUS_ON_GREEN}`}>
                  Change pick
                </Link>
              )}
            </p>
          )}
        </div>
        {right}
      </div>
    </article>
  );
}
