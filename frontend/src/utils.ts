/**
 * How long password-reset links are valid (hours). Must match
 * RESET_TOKEN_EXPIRE_HOURS in the backend config (app/config.py).
 */
export const RESET_TOKEN_EXPIRE_HOURS = 1;

/**
 * Suggested default multipliers for special tournaments.
 * Used to pre-populate the multiplier field during league creation and
 * schedule management. Managers can override these values.
 *
 * Majors: 2× (Masters, PGA Championship, U.S. Open, The Open Championship)
 * The Players Championship: 1.5×
 * Everything else: 1×
 */
const MAJOR_PATTERNS = [
  "masters tournament",
  "pga championship",
  "u.s. open",
  "the open championship",
];
// "The Open" is the ESPN name for The Open Championship. Checked separately
// because "the open" as a substring would false-positive on "Sony Open", etc.
const THE_OPEN_EXACT = /^the open$/i;
const PLAYERS_PATTERNS = ["players championship", "the players"];

export function suggestedMultiplier(tournamentName: string): number {
  const lower = tournamentName.toLowerCase();
  if (MAJOR_PATTERNS.some((p) => lower.includes(p))) return 2.0;
  if (THE_OPEN_EXACT.test(tournamentName.trim())) return 2.0;
  if (PLAYERS_PATTERNS.some((p) => lower.includes(p))) return 1.5;
  return 1.0;
}

/**
 * Strips sponsorship suffixes from PGA Tour event names.
 * ESPN names include " pres. by Sponsor" or " presented by Sponsor".
 * Examples:
 *   "Arnold Palmer Invitational pres. by Mastercard" → "Arnold Palmer Invitational"
 *   "the Memorial Tournament pres. by Workday"       → "The Memorial Tournament"
 *   "THE PLAYERS Championship"                       → "The Players Championship"
 */
export function fmtTournamentName(name: string): string {
  return name.replace(/\s+(?:pres\.|presented)\s+by\s+.+$/i, "").trim().replace(/^the /, "The ").replace("THE PLAYERS", "The Players");
}

/** Tournament name for use inside a sentence: "the U.S. Open", "the Memorial Tournament". */
export function theTournament(name: string): string {
  return `the ${fmtTournamentName(name).replace(/^the\s+/i, "")}`;
}

/** "Live, 1.5× points", "1.5× points", "Live" or "". Shown as plain text, `font-semibold`. */
export function tournamentNote(status: string, multiplier: number | undefined): string {
  return [status === "in_progress" && "Live", multiplier && multiplier > 1 && `${multiplier}× points`].filter(Boolean).join(", ");
}

/**
 * Where to go after signing in, from the `next` query param. Anyone can write that link, so only
 * paths on this site pass: "//host", "/\\host" and "/<tab>/host" all lead to other sites.
 */
export function safeNext(next: string | null): string | null {
  return next && /^\/(?![/\\\s])/.test(next) ? next : null;
}

/**
 * Formats a YYYY-MM-DD date string as "Mar 16" (short month + day).
 * Appends T12:00:00 to avoid UTC→local date shift on midnight boundaries.
 */
export function formatDate(dateStr: string): string {
  const d = new Date(dateStr + "T12:00:00");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "Feb 5–8", or "Jun 30–Jul 3" across months. */
export function formatDates(start: string, end: string): string {
  return `${formatDate(start)}–${start.slice(0, 7) === end.slice(0, 7) ? Number(end.slice(8, 10)) : formatDate(end)}`;
}

/** What `<TitleStrip />` says about a tournament. */
export function tournamentTitle(t: { name: string; status: string; start_date: string; end_date: string; purse_usd: number | null; effective_multiplier: number }) {
  const purse = formatPurse(t.purse_usd);
  return {
    name: fmtTournamentName(t.name),
    status: { in_progress: "Live", completed: "Final" }[t.status],
    details: [
      formatDates(t.start_date, t.end_date),
      ...(purse ? [`${purse} purse`] : []),
      ...(t.effective_multiplier > 1 ? [`${t.effective_multiplier}× points`] : []),
    ],
  };
}

/**
 * Formats an ISO datetime string as "March 16, 2025" (long month + day + year).
 */
export function formatDateLong(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Formats a point/dollar amount with sign and $ prefix.
 * Returns "—" for null values.
 *
 * abbreviated=true (default): uses M/K shorthand (e.g. "$2.50M", "$2M", "$150K")
 * abbreviated=false: full number with commas (e.g. "$2,500,000")
 */
export function formatPoints(pts: number | null, abbreviated = true): string {
  if (pts === null) return "—";
  const sign = pts < 0 ? "-" : "";
  const abs = Math.abs(pts);
  if (abbreviated) {
    // 999,950 and up would round to "1000K"
    if (abs >= 999_950) return `${sign}$${(abs / 1_000_000).toFixed(2).replace(".00", "")}M`;
    if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1).replace(".0", "")}K`;
  }
  return `${sign}$${abs.toLocaleString()}`;
}

/**
 * Formats a purse/dollar amount with M/K abbreviation.
 * Returns null when the input is null.
 */
export function formatPurse(purse: number | null): string | null {
  if (purse === null) return null;
  if (purse >= 1_000_000) {
    const m = purse / 1_000_000;
    return `$${m % 1 === 0 ? m : m.toFixed(1)}M`;
  }
  return `$${Math.round(purse / 1000)}K`;
}

/** "8 members, snake draft" */
export function playoffFormat(config: { playoff_size: number; draft_style: string }): string {
  return `${config.playoff_size} members, ${config.draft_style.replace(/_/g, " ")} draft`;
}

/** Golf-style rank label: "1", "T2", "T2", "4" */
export function formatRank(rank: number, isTied: boolean): string {
  return isTied ? `T${rank}` : `${rank}`;
}

/** "1st", "2nd", "11th", "36th", for a rank in a sentence or on a card. */
export function formatOrdinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

/** How a picked golfer finished: "Missed cut", "Withdrew", "T5th" or undefined when there is no place. */
export function pickFinish(pick: { position: number | null; is_tied: boolean; golfer_status: string | null }): string | undefined {
  return { CUT: "Missed cut", MDF: "Missed the final round", WD: "Withdrew", DQ: "Disqualified" }[pick.golfer_status ?? ""]
    ?? (pick.position !== null ? `${pick.is_tied ? "T" : ""}${formatOrdinal(pick.position)}` : undefined);
}

/**
 * Returns an ISO year-week key (e.g. "2025-W12") for a YYYY-MM-DD date string.
 * Used to detect schedule conflicts where two tournaments fall in the same week.
 */
export function isoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d, 12); // noon to avoid DST edge cases
  const day = date.getDay() || 7; // convert Sun=0 to 7 (Mon=1..Sun=7)
  date.setDate(date.getDate() + 4 - day); // advance to Thursday of this ISO week
  const yearStart = new Date(date.getFullYear(), 0, 1, 12);
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getFullYear()}-W${String(week).padStart(2, "0")}`;
}
