/** Golf scores in words, for the leaderboard and for your golfer's board on the dashboard. */

import type { LeaderboardEntry } from "../../api/endpoints";
import { formatOrdinal } from "../../utils";
import type { Fact } from "../Board";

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

/** "Thursday at 9:14 AM" or "Thu at 9:14 AM", with the time kept on one line. */
export function fmtTeeDay(iso: string, weekday: "long" | "short" = "long"): string {
  return `${new Date(iso).toLocaleDateString("en-US", { weekday })} at ${fmtTeeTime(iso, null).replace(/\s/, "\u00a0")}`;
}

/** "Thu 9:12 AM", for a big number. */
export function fmtTeeShort(iso: string): string {
  return fmtTeeDay(iso, "short").replace(" at ", " ");
}

/** Your golfer's first tee time, for `<Board tee />`. */
export function teesOff(iso: string): { text: string; fact: Fact } {
  return { text: `Tees off ${fmtTeeDay(iso, "short")}`, fact: [fmtTeeShort(iso), "Tees off"] };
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

/** "Missed the cut at +5", "Withdrew", or null while they're playing. */
export function outLine(e: LeaderboardEntry): string | null {
  if (!e.status || !(e.status in OUT)) return null;
  const score = fmtStp(e.total_score_to_par);
  return score ? `${OUT[e.status]} at ${score}` : OUT[e.status];
}

/** Place, score, today and thru, for big numbers. Empty before their first hole and once they're out. */
export function scoreFacts(e: LeaderboardEntry, round: number): Fact[] {
  const score = fmtStp(e.total_score_to_par);
  if (!score || outLine(e)) return [];
  const facts: Fact[] = [[score, "Score"]];
  if (e.finish_position !== null) facts.unshift([posLabel(e), "Place"]);
  const r = e.rounds.find((x) => x.round_number === round);
  if (r?.thru) facts.push([fmtStp(r.score_to_par) || "—", "Today"], [r.thru === 18 ? "F" : `${r.thru}`, "Thru"]);
  else if (r?.tee_time) facts.push([fmtTeeShort(r.tee_time), "Tees off"]);
  return facts;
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
