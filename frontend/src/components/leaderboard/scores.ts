/** Golf scores in words, for the leaderboard and for your golfer's board on the dashboard. */

import type { LeaderboardEntry } from "../../api/endpoints";
import { formatOrdinal } from "../../utils";

const OUT: Record<string, string> = {
  CUT: "Missed the cut",
  MDF: "Missed the final round",
  WD: "Withdrew",
  DQ: "Disqualified",
};

/** Score to par: "-3", "E", "+1", or "" when there is none. */
export function fmtStp(stp: number | null | undefined): string {
  if (stp === null || stp === undefined) return "";
  if (stp === 0) return "E";
  return stp > 0 ? `+${stp}` : `${stp}`;
}

export function fmtTeeTime(iso: string, startedOnBack: boolean | null): string {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) + (startedOnBack ? "*" : "");
}

/** "Thursday at 9:14 AM", with the time kept on one line. */
export function fmtTeeDay(iso: string): string {
  return `${new Date(iso).toLocaleDateString("en-US", { weekday: "long" })} at ${fmtTeeTime(iso, null).replace(/\s/, "\u00a0")}`;
}

export function posLabel(e: LeaderboardEntry): string {
  if (e.finish_position !== null) return `${e.is_tied ? "T" : ""}${e.finish_position}`;
  return e.status && e.status in OUT ? e.status : "—";
}

/** "T5 at -1", "3rd at -11", "Missed the cut", or null before their first hole. */
export function scoreLine(e: LeaderboardEntry): string | null {
  if (e.status && e.status in OUT) return OUT[e.status];
  const score = fmtStp(e.total_score_to_par);
  if (!score) return null;
  return e.finish_position === null ? score : `${e.is_tied ? posLabel(e) : formatOrdinal(e.finish_position)} at ${score}`;
}

/** The latest round anyone has started. */
export function currentRound(entries: LeaderboardEntry[]): number {
  return Math.max(1, ...entries.flatMap((e) => e.rounds.filter((r) => (r.thru ?? 0) > 0).map((r) => r.round_number)));
}

/** "Round 4, even today", or the tee time before they start the round. Null when they're not playing it. */
export function todayLine(e: LeaderboardEntry, round: number): string | null {
  const r = e.rounds.find((x) => x.round_number === round);
  if (!r || (e.status && e.status in OUT)) return null;
  if (!r.thru) return r.tee_time ? `Round ${round}, tees off ${fmtTeeDay(r.tee_time)}` : null;
  return `Round ${round}, ${r.score_to_par === 0 ? "even" : fmtStp(r.score_to_par)} ${r.thru === 18 ? "today" : `through ${r.thru}`}`;
}

/** Both halves of a team share one line on the leaderboard. Keeps the first. */
export function onePerTeam(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  const seen = new Set<string>();
  return entries.filter((e) => {
    if (seen.has(e.golfer_id)) return false;
    if (e.partner_golfer_id) seen.add(e.partner_golfer_id);
    return true;
  });
}

export function entryName(e: LeaderboardEntry): string {
  return e.partner_name ? `${e.golfer_name} and ${e.partner_name}` : e.golfer_name;
}

/** First place, then everyone else still playing, best first. Null until someone has a score. */
export function leaders(entries: LeaderboardEntry[]): [LeaderboardEntry, ...LeaderboardEntry[]] | null {
  const [first, ...rest] = onePerTeam(entries)
    .filter((e) => e.total_score_to_par !== null && !(e.status && e.status in OUT))
    .sort((a, b) => a.total_score_to_par! - b.total_score_to_par! || (a.finish_position ?? 999) - (b.finish_position ?? 999));
  return first ? [first, ...rest] : null;
}

const shots = (n: number) => `${n} shot${n === 1 ? "" : "s"}`;

/** "Wyndham Clark leads at -6", "Wyndham Clark and Sam Stevens lead at -6", "3 golfers tied for the lead at -6". */
export function leadLine(entries: LeaderboardEntry[]): string | null {
  const order = leaders(entries);
  if (!order) return null;
  const [first, second] = order;
  const at = `at ${fmtStp(first.total_score_to_par)}`;
  const tied = order.filter((e) => e.total_score_to_par === first.total_score_to_par).length;
  if (tied === 1) return `${entryName(first)} ${first.partner_name ? "lead" : "leads"} ${at}`;
  if (tied === 2 && !first.partner_name) return `${entryName(first)} and ${entryName(second)} lead ${at}`;
  return `${tied} ${first.partner_name ? "teams" : "golfers"} tied for the lead ${at}`;
}

/** "4 shots behind Wyndham Clark", "4 shots behind the leaders", "2 shots ahead of Sam Stevens", "Tied for the lead". Null when out or not started. */
export function gapLine(e: LeaderboardEntry, entries: LeaderboardEntry[]): string | null {
  const order = leaders(entries);
  if (!order || e.total_score_to_par === null || (e.status && e.status in OUT)) return null;
  const [first, second, third] = order;
  const behind = e.total_score_to_par - first.total_score_to_par!;
  if (behind > 0) return `${shots(behind)} behind ${second.total_score_to_par === first.total_score_to_par ? "the leaders" : entryName(first)}`;
  if (!second) return null;
  const ahead = second.total_score_to_par! - e.total_score_to_par;
  if (ahead === 0) return "Tied for the lead";
  return `${shots(ahead)} ahead of ${third?.total_score_to_par === second.total_score_to_par ? "second place" : entryName(second)}`;
}
