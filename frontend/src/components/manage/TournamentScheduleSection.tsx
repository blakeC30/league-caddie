import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { LeagueTournamentOut, PlayoffConfigOut, Tournament } from "../../api/endpoints";
import { useUpdateLeagueTournaments } from "../../hooks/useLeague";
import { BUTTON, BUTTON_SECONDARY, CARD, SECTION_TITLE, TEXT_LINK } from "../../styles";
import { fmtTournamentName, formatDate, isoWeekKey, suggestedMultiplier } from "../../utils";
import { TournamentListSkeleton } from "../Skeleton";
import { choiceClass, REQUIRED_ROUNDS } from "./constants";

export interface TournamentScheduleSectionProps {
  leagueId: string;
  allTournaments: Tournament[] | undefined;
  leagueTournaments: LeagueTournamentOut[] | undefined;
  isLoading: boolean;
  isScheduleLocked: boolean;
  playoffConfig: PlayoffConfigOut | undefined;
  hasInProgressTournament: boolean;
  nextUpcomingTournamentId: string | null;
  savedPlayoffRoundMap: Map<string, number>;
  hasPlayoffScheduleError: boolean;
  editingEligibleFutureTournaments: number;
  /** Called by parent to recompute editing-derived values. */
  onSelectedIdsChange: (ids: Set<string>) => void;
  /** Called by parent to recompute editing-derived values. */
  onMultipliersChange: (multipliers: Record<string, number>) => void;
}

export function TournamentScheduleSection({
  leagueId,
  allTournaments,
  leagueTournaments,
  isLoading,
  isScheduleLocked,
  playoffConfig,
  hasInProgressTournament,
  nextUpcomingTournamentId,
  savedPlayoffRoundMap,
  hasPlayoffScheduleError: parentHasPlayoffScheduleError,
  editingEligibleFutureTournaments,
  onSelectedIdsChange,
  onMultipliersChange,
}: TournamentScheduleSectionProps) {
  const updateSchedule = useUpdateLeagueTournaments(leagueId);
  const [scheduleEditing, setScheduleEditing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [multipliers, setMultipliers] = useState<Record<string, number>>({});
  const [scheduleSaved, setScheduleSaved] = useState(false);

  const initializedRef = useRef(false);
  useEffect(() => {
    if (leagueTournaments && !initializedRef.current) {
      const ids = new Set(leagueTournaments.map((t) => t.id));
      const mults = Object.fromEntries(leagueTournaments.map((t) => [t.id, t.effective_multiplier]));
      setSelectedIds(ids);
      setMultipliers(mults);
      onSelectedIdsChange(ids);
      onMultipliersChange(mults);
      initializedRef.current = true;
    }
  }, [leagueTournaments]); // eslint-disable-line react-hooks/exhaustive-deps

  const allTournamentsById = Object.fromEntries(
    (allTournaments ?? []).map((t) => [t.id, t])
  );

  function updateSelectedIds(newIds: Set<string>) {
    setSelectedIds(newIds);
    onSelectedIdsChange(newIds);
    setScheduleSaved(false);
  }

  function setMultiplierFor(id: string, value: number) {
    const newMults = { ...multipliers, [id]: value };
    setMultipliers(newMults);
    onMultipliersChange(newMults);
    setScheduleSaved(false);
  }

  function handleCancelSchedule() {
    if (leagueTournaments) {
      const ids = new Set(leagueTournaments.map((t) => t.id));
      const mults = Object.fromEntries(leagueTournaments.map((t) => [t.id, t.effective_multiplier]));
      setSelectedIds(ids);
      setMultipliers(mults);
      onSelectedIdsChange(ids);
      onMultipliersChange(mults);
    } else {
      setSelectedIds(new Set());
      setMultipliers({});
      onSelectedIdsChange(new Set());
      onMultipliersChange({});
    }
    setScheduleSaved(false);
    setScheduleEditing(false);
  }

  async function handleSaveSchedule() {
    await updateSchedule.mutateAsync(
      [...selectedIds].map((id) => ({
        tournament_id: id,
        multiplier: multipliers[id] ?? suggestedMultiplier(allTournamentsById[id]?.name ?? ""),
      }))
    );
    setScheduleSaved(true);
    setScheduleEditing(false);
  }

  // True when 2+ selected tournaments share an ISO week — blocks schedule save.
  const hasScheduleConflicts = (() => {
    const counts = new Map<string, number>();
    for (const t of allTournaments ?? []) {
      if (selectedIds.has(t.id)) {
        const wk = isoWeekKey(t.start_date);
        counts.set(wk, (counts.get(wk) ?? 0) + 1);
      }
    }
    return [...counts.values()].some((c) => c > 1);
  })();

  // Map<tournamentId, playoffRoundNumber> for the EDITING state.
  const editingPlayoffRoundMap = useMemo((): Map<string, number> => {
    if (!playoffConfig || playoffConfig.playoff_size === 0) return new Map();
    const required = REQUIRED_ROUNDS[playoffConfig.playoff_size] ?? 0;
    if (required === 0) return new Map();
    const allScheduled = (allTournaments ?? [])
      .filter((t) => selectedIds.has(t.id) && t.status === "scheduled")
      .sort((a, b) => a.start_date.localeCompare(b.start_date));
    const candidates = allScheduled.filter(
      (t) => hasInProgressTournament || t.id !== nextUpcomingTournamentId
    );
    const playoffSlice = candidates.slice(-required);
    return new Map(playoffSlice.map((t, i) => [t.id, i + 1]));
  }, [allTournaments, selectedIds, playoffConfig, nextUpcomingTournamentId, hasInProgressTournament]);

  // Group by month. Outside editing, only the tournaments on the schedule are listed.
  const byMonth = allTournaments?.filter((t) => scheduleEditing || selectedIds.has(t.id)).reduce<Record<string, typeof allTournaments>>((acc, t) => {
    const key = t.start_date.slice(0, 7);
    (acc[key] ??= []).push(t);
    return acc;
  }, {});

  const requiredForPlayoffs = REQUIRED_ROUNDS[playoffConfig?.playoff_size ?? 0] ?? 0;

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className={SECTION_TITLE}>Schedule</h2>
          <p className="text-sm text-gray-600">
            {isScheduleLocked
              ? "Locked. Picks have opened for the first playoff round, so the schedule can't change."
              : "The PGA Tour events that count for your league. If playoffs are on, the last ones become the playoff rounds."}
          </p>
        </div>
        {!isScheduleLocked && !scheduleEditing && (
          <button type="button" aria-label="Edit schedule" onClick={() => setScheduleEditing(true)} className={`${TEXT_LINK} -mt-2`}>
            Edit
          </button>
        )}
      </div>

      {!allTournaments || isLoading ? (
        <TournamentListSkeleton />
      ) : !scheduleEditing && selectedIds.size === 0 ? (
        <p className="text-sm text-gray-600">No tournaments on the schedule yet.</p>
      ) : (
        <div className="space-y-6">
          {Object.entries(byMonth ?? {})
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([month, monthTournaments]) => {
              const weekEntries = Object.entries(
                [...monthTournaments]
                  .sort((a, b) => a.start_date.localeCompare(b.start_date))
                  .reduce<Record<string, typeof monthTournaments>>((acc, t) => {
                    const wk = isoWeekKey(t.start_date);
                    (acc[wk] ??= []).push(t);
                    return acc;
                  }, {})
              ).sort(([a], [b]) => a.localeCompare(b));

              return (
                <div key={month}>
                  <h3 className="mb-1 text-sm font-semibold text-gray-900">
                    {new Date(month + "-15").toLocaleString("default", { month: "long", year: "numeric" })}
                  </h3>
                  <ul className="border-t border-gray-200 divide-y divide-gray-200 text-sm">
                    {weekEntries.map(([weekKey, weekTournaments]) => {
                      const selectedInWeek = weekTournaments.filter((t) => selectedIds.has(t.id));
                      const hasWeekConflict = selectedInWeek.length > 1;
                      return (
                        <Fragment key={weekKey}>
                          {weekTournaments.map((t) => {
                            const checked = selectedIds.has(t.id);
                            const effectiveMultiplier = multipliers[t.id] ?? suggestedMultiplier(t.name);
                            const playoffRound = checked
                              ? (scheduleEditing ? editingPlayoffRoundMap : savedPlayoffRoundMap).get(t.id) ?? null
                              : null;
                            const details = (
                              <span className="flex-1 min-w-0 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
                                <span className={`block font-medium break-words ${t.status === "completed" ? "text-gray-600" : "text-gray-900"}`}>
                                  {fmtTournamentName(t.name)}
                                </span>
                                <span className="flex flex-wrap shrink-0 gap-x-3 text-gray-600 tabular-nums">
                                  <span>{formatDate(t.start_date)}</span>
                                  {checked && !scheduleEditing && effectiveMultiplier !== 1.0 && <span>{effectiveMultiplier}× points</span>}
                                  {playoffRound !== null && <span className="font-medium text-green-800">Playoff round {playoffRound}</span>}
                                </span>
                              </span>
                            );
                            return (
                              <li
                                key={t.id}
                                className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${scheduleEditing ? "px-2 py-1.5" : "py-2.5"} ${
                                  hasWeekConflict && checked ? "bg-amber-50" : ""
                                }`}
                              >
                                {scheduleEditing ? (
                                  <label className="flex flex-1 basis-56 min-w-0 min-h-11 items-center gap-3 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => {
                                        const n = new Set(selectedIds);
                                        if (checked) n.delete(t.id); else n.add(t.id);
                                        updateSelectedIds(n);
                                      }}
                                      className="h-5 w-5 shrink-0 accent-green-800"
                                    />
                                    {details}
                                  </label>
                                ) : details}

                                {checked && scheduleEditing && (
                                  <div role="group" aria-label={`Points multiplier for ${fmtTournamentName(t.name)}`} className="flex gap-1 max-sm:pl-8">
                                    {[1.0, 1.5, 2.0].map((preset) => (
                                      <button
                                        key={preset}
                                        type="button"
                                        aria-pressed={effectiveMultiplier === preset}
                                        onClick={() => setMultiplierFor(t.id, preset)}
                                        className={choiceClass(effectiveMultiplier === preset)}
                                      >
                                        {preset}×
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                          {hasWeekConflict && (
                            <li className="px-2 py-3 bg-amber-50 text-amber-900">
                              Only one tournament a week can count. Uncheck {fmtTournamentName(selectedInWeek[0].name)} or{" "}
                              {fmtTournamentName(selectedInWeek[1].name)}.
                            </li>
                          )}
                        </Fragment>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
        </div>
      )}
      {scheduleEditing && (
        <div className="space-y-3">
          {hasScheduleConflicts && (
            <p role="alert" className="text-sm text-red-700">Two tournaments are in the same week. Uncheck one to save.</p>
          )}
          {parentHasPlayoffScheduleError && (
            <p role="alert" className="text-sm text-red-700">
              Your playoffs need {requiredForPlayoffs} upcoming tournament{requiredForPlayoffs !== 1 ? "s" : ""}. This
              schedule has {editingEligibleFutureTournaments}. Add more to save.
            </p>
          )}
          {updateSchedule.isError && (
            <p role="alert" className="text-sm text-red-700">The schedule wasn't saved. Try again.</p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSaveSchedule}
              disabled={updateSchedule.isPending || hasScheduleConflicts || parentHasPlayoffScheduleError}
              className={BUTTON}
            >
              {updateSchedule.isPending ? "Saving…" : "Save schedule"}
            </button>
            <button type="button" onClick={handleCancelSchedule} className={BUTTON_SECONDARY}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {scheduleSaved && !scheduleEditing && (
        <p role="status" className="text-sm font-medium text-green-800">Schedule saved.</p>
      )}
    </section>
  );
}
