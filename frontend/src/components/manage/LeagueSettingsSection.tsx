import { useEffect, useState } from "react";
import type { League } from "../../api/endpoints";
import { useUpdateLeague } from "../../hooks/useLeague";
import { BUTTON, BUTTON_SECONDARY, CARD, INPUT, SECTION_TITLE, SECTION_LINK } from "../../styles";
import { formatPoints } from "../../utils";

export interface LeagueSettingsSectionProps {
  league: League | undefined;
  leagueId: string;
}

export function LeagueSettingsSection({ league, leagueId }: LeagueSettingsSectionProps) {
  const updateLeague = useUpdateLeague(leagueId);
  const [settingsEditing, setSettingsEditing] = useState(false);
  const [settingsName, setSettingsName] = useState("");
  const [settingsNoPick, setSettingsNoPick] = useState("50000");
  const [settingsAutoAccept, setSettingsAutoAccept] = useState(false);
  const [autoAcceptError, setAutoAcceptError] = useState("");

  // Not while editing: a background refetch would wipe what the manager typed.
  useEffect(() => {
    if (league && !settingsEditing) {
      setSettingsName(league.name);
      setSettingsNoPick(String(Math.abs(league.no_pick_penalty)));
      setSettingsAutoAccept(league.auto_accept_requests);
    }
  }, [league, settingsEditing]);

  function handleCancelSettings() {
    setAutoAcceptError("");
    setSettingsEditing(false);
  }

  async function handleSaveSettings() {
    try {
      setAutoAcceptError("");
      await updateLeague.mutateAsync({
        name: settingsName,
        no_pick_penalty: parseInt(settingsNoPick, 10) || 0,
        auto_accept_requests: settingsAutoAccept,
      });
      setSettingsEditing(false);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { detail?: string } } })?.response?.data?.detail ?? "The settings weren't saved. Try again.";
      setAutoAcceptError(msg);
    }
  }

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="flex items-center justify-between gap-4">
        <h2 className={SECTION_TITLE}>Settings</h2>
        {!settingsEditing && (
          <button type="button" aria-label="Edit settings" onClick={() => setSettingsEditing(true)} className={SECTION_LINK}>
            Edit
          </button>
        )}
      </div>
      {settingsEditing ? (
        <div className="space-y-5">
          <label className="block space-y-1">
            <span className="block text-sm font-medium text-gray-900">League name</span>
            <input
              type="text"
              value={settingsName}
              onChange={(e) => setSettingsName(e.target.value)}
              maxLength={50}
              className={INPUT}
            />
            {settingsName.length >= 40 && <span className="block text-sm text-gray-600 tabular-nums">{settingsName.length} of 50 characters</span>}
          </label>
          <div className="space-y-1">
            <label htmlFor="no-pick-penalty" className="block text-sm font-medium text-gray-900">No-pick penalty</label>
            <div className="flex items-center gap-2 max-w-48">
              <span className="text-sm text-gray-900">-$</span>
              <input
                id="no-pick-penalty"
                type="text"
                inputMode="numeric"
                aria-describedby="no-pick-penalty-help"
                value={settingsNoPick}
                onChange={(e) =>
                  setSettingsNoPick(e.target.value.replace(/[^0-9]/g, ""))
                }
                onBlur={() =>
                  setSettingsNoPick(String(Math.min(500000, parseInt(settingsNoPick, 10) || 0)))
                }
                className={INPUT}
              />
            </div>
            <p id="no-pick-penalty-help" className="text-sm text-gray-600">For each week without a pick. $500,000 at most.</p>
          </div>
          <label className="flex items-start gap-3 min-h-11 cursor-pointer">
            <input
              type="checkbox"
              checked={settingsAutoAccept}
              onChange={(e) => setSettingsAutoAccept(e.target.checked)}
              className="mt-0.5 h-5 w-5 shrink-0 accent-green-800"
            />
            <span className="text-sm">
              <span className="block font-medium text-gray-900">Let people join without approval</span>
              <span className="block text-gray-600">Turning this on also lets in everyone already waiting.</span>
            </span>
          </label>
        </div>
      ) : (
        <dl className="[&>:last-child]:pb-0 border-t border-gray-200 divide-y divide-gray-200 text-sm">
          {[
            ["League name", league?.name],
            ["No-pick penalty", league && formatPoints(-Math.abs(league.no_pick_penalty), false)],
            ["Join without approval", league && (league.auto_accept_requests ? "On" : "Off")],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between sm:justify-start gap-4 py-3.5">
              <dt className="shrink-0 text-gray-600 sm:w-52">{label}</dt>
              <dd className="min-w-0 max-sm:text-right font-medium text-gray-900 break-words tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {autoAcceptError && (
        <p role="alert" className="text-sm text-red-700">{autoAcceptError}</p>
      )}
      {settingsEditing && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={handleSaveSettings} disabled={updateLeague.isPending} className={BUTTON}>
            {updateLeague.isPending ? "Saving…" : "Save settings"}
          </button>
          <button type="button" onClick={handleCancelSettings} className={BUTTON_SECONDARY}>
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}
