/**
 * PlayoffPreferenceEditor — reusable ranked preference list editor.
 *
 * Used by MakePick during a playoff week. The page around it has the title.
 */

import { useEffect, useMemo, useState } from "react";
import { BUTTON, CARD, FOCUS_INSET, MENU_ITEM } from "../styles";
import { GolferAvatar } from "./GolferAvatar";
import { ClearableInput } from "./ClearableInput";
import { LoadError } from "./LoadError";
import { useTournamentField, useAllGolfers } from "../hooks/usePick";
import { useSubmitPreferences } from "../hooks/usePlayoff";
import type { PlayoffPreference } from "../hooks/usePlayoff";
import type { Golfer, GolferInField } from "../api/endpoints";

const NOTE = "text-sm text-gray-900 bg-stone-100 rounded-lg px-4 py-3";

interface PlayoffPreferenceEditorProps {
  leagueId: string;
  podId: number;
  tournamentId: string;
  currentPreferences: PlayoffPreference[];
  picksPerRound?: number;
  requiredCount?: number;   // pod_size * picks_per_round — exact number to submit
  deadline?: string;        // ISO datetime; preferences lock when this moment passes
  onSaveSuccess?: () => void;
  isTeamEvent?: boolean;
}

export function PlayoffPreferenceEditor(props: PlayoffPreferenceEditorProps) {
  const { leagueId, podId, tournamentId, currentPreferences, picksPerRound, requiredCount, deadline, onSaveSuccess, isTeamEvent = false } = props;

  // Preferences are locked once the first R1 tee time has passed.
  const isWindowClosed = deadline ? new Date() >= new Date(deadline) : false;

  const fieldQuery = useTournamentField(tournamentId);
  const golfersQuery = useAllGolfers();
  const rawField = fieldQuery.data;
  const allGolfers = golfersQuery.data;
  const fieldNotReleased = Array.isArray(rawField) && rawField.length === 0;
  const field = useMemo(
    () => fieldNotReleased ? (allGolfers ?? []) : (rawField ?? []),
    [fieldNotReleased, allGolfers, rawField],
  );
  const submit = useSubmitPreferences(leagueId, podId);

  const [ranked, setRanked] = useState<string[]>(() =>
    currentPreferences.map((p) => p.golfer_id)
  );
  const [search, setSearch] = useState("");
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    setRanked(currentPreferences.map((p) => p.golfer_id));
  }, [currentPreferences]);

  const rankedSet = useMemo(() => new Set(ranked), [ranked]);

  // For team events, build a map from golfer_id → partner_golfer_id so we can
  // exclude partners when one half of a team is already ranked.
  const partnerOf = useMemo(() => {
    const m: Record<string, string> = {};
    if (isTeamEvent) {
      for (const g of (rawField ?? []) as GolferInField[]) {
        if (g.partner_golfer_id) m[g.id] = g.partner_golfer_id;
      }
    }
    return m;
  }, [isTeamEvent, rawField]);

  // Display name: "Name / Partner" for team events, "Name" for individual.
  const displayName = useMemo(() => {
    // The saved names show until the field loads.
    const m: Record<string, string> = Object.fromEntries(currentPreferences.map((p) => [p.golfer_id, p.golfer_name]));
    for (const g of field ?? []) {
      const f = g as GolferInField;
      m[g.id] = isTeamEvent && f.partner_name
        ? `${g.name} / ${f.partner_name}`
        : g.name;
    }
    return m;
  }, [field, isTeamEvent, currentPreferences]);

  // For team events, track which golfer_ids have their partner already ranked.
  const excludedByPartner = useMemo(() => {
    const s = new Set<string>();
    if (isTeamEvent) {
      for (const id of ranked) {
        const pid = partnerOf[id];
        if (pid) s.add(pid);
      }
    }
    return s;
  }, [isTeamEvent, ranked, partnerOf]);

  const golferMap = useMemo(() => {
    const m: Record<string, Golfer> = {};
    for (const g of field ?? []) m[g.id] = g;
    return m;
  }, [field]);

  const filteredField = useMemo(() => {
    if (field.length === 0) return [];
    const q = search.toLowerCase();
    return field
      .filter((g) => {
        if (rankedSet.has(g.id)) return false;
        // For team events, hide partners that are already covered by ranking the other half.
        if (isTeamEvent && excludedByPartner.has(g.id)) return false;
        if (q && !displayName[g.id]?.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => (displayName[a.id] ?? a.name).localeCompare(displayName[b.id] ?? b.name));
  }, [field, rankedSet, search, isTeamEvent, excludedByPartner, displayName]);

  function addGolfer(id: string) {
    setRanked((prev) => [...prev, id]);
    setSaveSuccess(false);
  }

  function removeGolfer(id: string) {
    setRanked((prev) => prev.filter((g) => g !== id));
    setSaveSuccess(false);
  }

  function moveUp(idx: number) {
    if (idx === 0) return;
    setRanked((prev) => {
      const next = [...prev];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      return next;
    });
    setSaveSuccess(false);
  }

  function moveDown(idx: number) {
    if (idx === ranked.length - 1) return;
    setRanked((prev) => {
      const next = [...prev];
      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
      return next;
    });
    setSaveSuccess(false);
  }

  function handleSubmit() {
    setSaveError("");
    setSaveSuccess(false);
    submit.mutate(ranked, {
      onSuccess: () => {
        setSaveSuccess(true);
        onSaveSuccess?.();
      },
      onError: (e) =>
        setSaveError(
          (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail ??
            "Your rankings weren’t saved. Try again."
        ),
    });
  }

  if (fieldQuery.isLoadingError || (fieldNotReleased && golfersQuery.isLoadingError)) {
    return <LoadError what="the golfers" onRetry={() => [fieldQuery, golfersQuery].forEach((q) => { if (q.isLoadingError) void q.refetch(); })} />;
  }

  return (
    <section className={`${CARD} space-y-5`}>
      {fieldNotReleased && (
        <p className={NOTE}><span className="font-bold">The field isn’t out yet.</span> If a golfer you rank doesn’t play, they’re skipped and the next one on your list is used.</p>
      )}
      {isWindowClosed && (
        <p className={NOTE}><span className="font-bold">Rankings are closed.</span> The tournament has started.</p>
      )}
      {!isWindowClosed && <div className="space-y-1">
        {requiredCount !== undefined ? (
          <p className="text-sm text-gray-600">
            Rank exactly <span className="font-semibold text-gray-900">{requiredCount} golfers</span> in order.
            {picksPerRound !== undefined && ` You get ${picksPerRound} this round, so the rest are backups.`}
          </p>
        ) : picksPerRound !== undefined && (
          <p className="text-sm text-gray-600">
            Rank at least {picksPerRound} golfer{picksPerRound !== 1 ? "s" : ""} in order.
          </p>
        )}
        <p className="text-sm text-gray-600">
          When the tournament starts, you get your highest-ranked golfer still available, in the league’s draft order. Rankings lock at the first tee time.
        </p>
      </div>}

      {/* Ranked list */}
      {ranked.length > 0 ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-base font-semibold text-gray-900">Your ranked list</h2>
            {requiredCount !== undefined && (
              <span className={`text-sm font-semibold tabular-nums ${ranked.length === requiredCount ? "text-green-800" : "text-gray-900"}`}>
                {ranked.length}/{requiredCount}
              </span>
            )}
          </div>
          {ranked.map((id, idx) => {
            const g = golferMap[id];
            return (
              <div
                key={id}
                className="flex items-center gap-2 bg-gray-50 rounded-lg pl-3 py-1"
              >
                <span className="text-sm font-bold text-gray-900 tabular-nums w-5 flex-shrink-0">
                  {idx + 1}
                </span>
                {g && <GolferAvatar pgaTourId={g.pga_tour_id} name={g.name} className="size-10" />}
                <span className="flex-1 min-w-0 text-sm font-semibold text-gray-900">
                  {displayName[id]}
                </span>
                {g?.world_ranking && (
                  <span className="max-sm:hidden text-sm text-gray-600 tabular-nums flex-shrink-0">#{g.world_ranking}</span>
                )}
                {!isWindowClosed && <div className="flex">
                  <button
                    onClick={() => moveUp(idx)}
                    disabled={idx === 0}
                    className={`w-9 sm:w-11 h-11 flex items-center justify-center text-gray-600 hover:text-gray-900 disabled:opacity-30 rounded-lg hover:bg-gray-200 transition-colors ${FOCUS_INSET}`}
                    title="Move up"
                    aria-label={`Move ${displayName[id] ?? "golfer"} up`}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 15.75 7.5-7.5 7.5 7.5" />
                    </svg>
                  </button>
                  <button
                    onClick={() => moveDown(idx)}
                    disabled={idx === ranked.length - 1}
                    className={`w-9 sm:w-11 h-11 flex items-center justify-center text-gray-600 hover:text-gray-900 disabled:opacity-30 rounded-lg hover:bg-gray-200 transition-colors ${FOCUS_INSET}`}
                    title="Move down"
                    aria-label={`Move ${displayName[id] ?? "golfer"} down`}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                    </svg>
                  </button>
                  <button
                    onClick={() => removeGolfer(id)}
                    className={`w-9 sm:w-11 h-11 flex items-center justify-center text-red-700 rounded-lg hover:bg-red-50 transition-colors ${FOCUS_INSET}`}
                    title="Remove"
                    aria-label={`Remove ${displayName[id] ?? "golfer"}`}
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>}
              </div>
            );
          })}
        </div>
      ) : !isWindowClosed && (
        <p className="text-sm text-gray-600">Search for golfers below and add them to your ranked list.</p>
      )}

      {/* Submit */}
      {!isWindowClosed && <div className="flex items-center gap-3">
        <button
          onClick={handleSubmit}
          disabled={submit.isPending || ranked.length === 0 || (requiredCount !== undefined && ranked.length !== requiredCount)}
          className={BUTTON}
        >
          {submit.isPending ? "Saving…" : "Save rankings"}
        </button>
        {requiredCount !== undefined && ranked.length !== requiredCount && ranked.length > 0 && (
          <span className="text-sm font-medium text-gray-900">
            {ranked.length < requiredCount
              ? `Add ${requiredCount - ranked.length} more`
              : `Remove ${ranked.length - requiredCount} extra`}
          </span>
        )}
        {saveSuccess && (
          <span className="text-sm text-green-800 font-medium flex items-center gap-1">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
            </svg>
            Saved
          </span>
        )}
      </div>}
      {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}

      {/* Search & add — hidden once the preference window has closed */}
      {!isWindowClosed && <div className="space-y-2 border-t border-gray-200 pt-5">
        <h2 className="text-base font-semibold text-gray-900">Add golfers</h2>
        <ClearableInput
          placeholder="Search golfers…"
          aria-label="Search golfers"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch("")}
        />
        <div className="max-h-64 overflow-y-auto">
          {filteredField.length === 0 && (
            <p className="text-sm text-gray-600 py-2">
              {rawField !== undefined ? (search ? "No matches" : "All golfers ranked") : "Loading golfers…"}
            </p>
          )}
          {filteredField.map((g) => (
            <button
              key={g.id}
              onClick={() => addGolfer(g.id)}
              className={`${MENU_ITEM} rounded-lg text-gray-900 hover:bg-gray-50`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <GolferAvatar pgaTourId={g.pga_tour_id} name={g.name} className="size-10" />
                {displayName[g.id] ?? g.name}
              </span>
              {g.world_ranking && (
                <span className="text-sm text-gray-600 tabular-nums flex-shrink-0">#{g.world_ranking}</span>
              )}
            </button>
          ))}
        </div>
      </div>}
    </section>
  );
}
