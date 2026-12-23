/**
 * Settings — user account settings page.
 *
 * Accessible at /settings (linked from the username pill in the nav).
 * Names, email choices, and leaving leagues.
 */

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { usersApi, type League } from "../api/endpoints";
import { useAuth } from "../hooks/useAuth";
import { useAuthStore } from "../store/authStore";
import { useMyLeagues, useLeaveLeague, useIsManager, useRenewal } from "../hooks/useLeague";
import { SkeletonBlock } from "../components/Skeleton";
import { formatDateLong as formatDate } from "../utils";
import { BUTTON, BUTTON_SECONDARY, CARD, FOCUS, INPUT, PAGE_TITLE, SECTION_TITLE, SECTION_LINK, TEXT_LINK } from "../styles";

const DT = "text-sm text-gray-600";
const DD = "text-sm font-medium text-gray-900 break-words";
const LABEL = "block text-sm font-medium text-gray-900";

function CharCount({ value }: { value: string }) {
  return value.length >= 40 ? <p className="text-sm text-gray-600 text-right tabular-nums">{value.length}/50</p> : null;
}

function EmailSwitch({ label, help, checked, disabled, onChange }: {
  label: string;
  help: string;
  checked: boolean;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`w-full min-h-11 py-3 flex items-center justify-between gap-6 text-left disabled:opacity-60 ${FOCUS}`}
    >
      <span>
        <span className="block text-sm font-medium text-gray-900">{label}</span>
        <span className="block text-sm text-gray-600">{help}</span>
      </span>
      <span className={`shrink-0 inline-flex h-6 w-11 items-center rounded-full transition-colors ${checked ? "bg-green-800" : "bg-gray-500"}`}>
        <span className={`h-4 w-4 rounded-full bg-white transition-transform motion-reduce:transition-none ${checked ? "translate-x-6" : "translate-x-1"}`} />
      </span>
    </button>
  );
}

// Extracted so each row can call useIsManager independently (hook rules).
function LeagueRow({
  league,
  isEditing,
}: {
  league: League;
  isEditing: boolean;
}) {
  const isManager = useIsManager(league.id);

  const { mutate: leaveLeague, isPending, error, reset } = useLeaveLeague();
  const [confirming, setConfirming] = useState(false);
  const { data: renewal } = useRenewal(league.id, confirming);

  // Collapse confirmation when the parent exits edit mode.
  useEffect(() => {
    if (!isEditing) {
      setConfirming(false);
      reset();
    }
  }, [isEditing, reset]);

  if (confirming) {
    return (
      <li className="py-4 space-y-3">
        {error && <p role="alert" className="text-sm text-red-700">You couldn't be removed from this league. Try again.</p>}
        <p className="text-sm text-gray-900">
          Leave <span className="font-semibold">{league.name}</span>?{" "}
          {renewal?.season_over
            ? "You can still look back at the seasons you finished."
            : "Your picks this season are deleted, and this can't be undone."}
        </p>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => leaveLeague(league.id, { onSuccess: () => setConfirming(false) })}
            disabled={isPending}
            className={`inline-flex items-center justify-center min-h-11 px-5 bg-red-700 hover:bg-red-800 disabled:opacity-40 text-white text-sm font-semibold rounded-lg transition-colors ${FOCUS}`}
          >
            {isPending ? "Leaving…" : "Leave league"}
          </button>
          <button
            type="button"
            onClick={() => { setConfirming(false); reset(); }}
            disabled={isPending}
            className={BUTTON_SECONDARY}
          >
            Cancel
          </button>
        </div>
      </li>
    );
  }

  return (
    <li className="min-h-14 py-1 flex items-center justify-between gap-4">
      <Link to={`/leagues/${league.id}`} className={`${TEXT_LINK} min-w-0`}>
        <span className="min-w-0 break-words">{league.name}</span>
      </Link>
      {!isEditing ? (
        <Link to={`/leagues/${league.id}/rules`} aria-label={`Rules for ${league.name}`} className={`${TEXT_LINK} shrink-0`}>
          Rules
        </Link>
      ) : isManager ? (
        <span className="shrink-0 text-sm text-gray-600">Manager</span>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          aria-label={`Leave ${league.name}`}
          className={`shrink-0 min-h-11 text-sm font-medium text-red-700 underline-offset-4 hover:underline rounded-lg ${FOCUS}`}
        >
          Leave
        </button>
      )}
    </li>
  );
}

export function Settings() {
  const { user, token } = useAuth();
  const setAuth = useAuthStore((s) => s.setAuth);

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [firstName, setFirstName] = useState(user?.first_name ?? "");
  const [lastName, setLastName] = useState(user?.last_name ?? "");

  useEffect(() => {
    document.title = "Settings — League Caddie";
  }, []);
  const [profileEditing, setProfileEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const [remindersEnabled, setRemindersEnabled] = useState(
    user?.pick_reminders_enabled ?? true
  );
  const [remindersLoading, setRemindersLoading] = useState(false);
  const [managerEmailsEnabled, setManagerEmailsEnabled] = useState(
    user?.manager_emails_enabled ?? true
  );
  const [managerEmailsLoading, setManagerEmailsLoading] = useState(false);
  const [emailError, setEmailError] = useState(false);

  const { data: leagues, isLoading: leaguesLoading, isError: leaguesError, refetch: refetchLeagues } = useMyLeagues();
  const [isEditingLeagues, setIsEditingLeagues] = useState(false);

  function cancelProfileEditing() {
    setFirstName(user?.first_name ?? "");
    setLastName(user?.last_name ?? "");
    setDisplayName(user?.display_name ?? "");
    setError("");
    setSaved(false);
    setProfileEditing(false);
  }

  const hasProfileChanges =
    displayName.trim() !== (user?.display_name ?? "") ||
    firstName.trim() !== (user?.first_name ?? "") ||
    lastName.trim() !== (user?.last_name ?? "");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const missing: string[] = [];
    if (!firstName.trim()) missing.push("first name");
    if (!lastName.trim()) missing.push("last name");
    if (!displayName.trim()) missing.push("display name");
    if (missing.length > 0) {
      setError(`Enter your ${missing.join(", ")}.`);
      return;
    }
    setError("");
    setSaved(false);
    setLoading(true);
    try {
      const payload: Record<string, string> = {};
      if (displayName.trim() !== (user?.display_name ?? ""))
        payload.display_name = displayName.trim();
      if (firstName.trim() !== (user?.first_name ?? ""))
        payload.first_name = firstName.trim();
      if (lastName.trim() !== (user?.last_name ?? ""))
        payload.last_name = lastName.trim();
      const updated = await usersApi.updateMe(payload);
      setAuth(updated, token!);
      setSaved(true);
      setProfileEditing(false);
    } catch {
      setError("Your changes couldn't be saved. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleReminderToggle(enabled: boolean) {
    setRemindersEnabled(enabled);
    setRemindersLoading(true);
    setEmailError(false);
    try {
      const updated = await usersApi.updateMe({ pick_reminders_enabled: enabled });
      setAuth(updated, token!);
    } catch {
      setRemindersEnabled(!enabled);
      setEmailError(true);
    } finally {
      setRemindersLoading(false);
    }
  }

  async function handleManagerEmailsToggle(enabled: boolean) {
    setManagerEmailsEnabled(enabled);
    setManagerEmailsLoading(true);
    setEmailError(false);
    try {
      const updated = await usersApi.updateMe({ manager_emails_enabled: enabled });
      setAuth(updated, token!);
    } catch {
      setManagerEmailsEnabled(!enabled);
      setEmailError(true);
    } finally {
      setManagerEmailsLoading(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <h1 className={PAGE_TITLE}>Settings</h1>

      <section className={`${CARD} space-y-4`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className={SECTION_TITLE}>Your details</h2>
          <div className="flex items-center gap-4">
            {saved && <span role="status" className="text-sm text-gray-600">Saved</span>}
            {!profileEditing && (
              <button
                type="button"
                onClick={() => { setSaved(false); setProfileEditing(true); }}
                className={SECTION_LINK}
              >
                Edit names
              </button>
            )}
          </div>
        </div>

        {!profileEditing ? (
          <dl className="grid grid-cols-2 gap-4">
            <div><dt className={DT}>First name</dt><dd className={DD}>{user?.first_name || "—"}</dd></div>
            <div><dt className={DT}>Last name</dt><dd className={DD}>{user?.last_name || "—"}</dd></div>
            <div className="col-span-2"><dt className={DT}>Display name</dt><dd className={DD}>{user?.display_name}</dd></div>
          </dl>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="firstName" className={LABEL}>First name</label>
                <input
                  id="firstName"
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  maxLength={50}
                  className={INPUT}
                />
                <CharCount value={firstName} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="lastName" className={LABEL}>Last name</label>
                <input
                  id="lastName"
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  maxLength={50}
                  className={INPUT}
                />
                <CharCount value={lastName} />
              </div>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="displayName" className={LABEL}>Display name</label>
              <input
                id="displayName"
                type="text"
                aria-describedby="displayNameHelp"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={50}
                className={INPUT}
              />
              <p id="displayNameHelp" className="text-sm text-gray-600">The name your leagues see in standings and picks.</p>
              <CharCount value={displayName} />
            </div>

            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

            <div className="flex items-center gap-3">
              <button type="submit" disabled={loading || !hasProfileChanges} className={BUTTON}>
                {loading ? "Saving…" : "Save changes"}
              </button>
              <button type="button" onClick={cancelProfileEditing} className={BUTTON_SECONDARY}>Cancel</button>
            </div>
          </form>
        )}

        <dl className="grid gap-4 border-t border-gray-200 pt-4">
          <div>
            <dt className={DT}>Email</dt>
            <dd className={DD}>{user?.email}</dd>
            <dd className="text-sm text-gray-600">Your email can't be changed.</dd>
          </div>
          <div>
            <dt className={DT}>Member since</dt>
            <dd className={DD}>{user?.created_at ? formatDate(user.created_at) : "—"}</dd>
          </div>
        </dl>
      </section>

      <section className={`${CARD} space-y-2`}>
        <h2 className={SECTION_TITLE}>Emails</h2>
        <div className="[&>:last-child]:pb-0 divide-y divide-gray-200">
          <EmailSwitch
            label="Pick reminders"
            help="Email me on Wednesday if I haven't made a pick."
            checked={remindersEnabled}
            disabled={remindersLoading}
            onChange={handleReminderToggle}
          />
          <EmailSwitch
            label="Emails from league managers"
            help="News and updates from the people running your leagues."
            checked={managerEmailsEnabled}
            disabled={managerEmailsLoading}
            onChange={handleManagerEmailsToggle}
          />
        </div>
        {emailError && <p role="alert" className="text-sm text-red-700">That change couldn't be saved. Try again.</p>}
      </section>

      <section className={`${CARD} space-y-2`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className={SECTION_TITLE}>My Leagues</h2>
          {!!leagues?.length && (
            <button type="button" onClick={() => setIsEditingLeagues(!isEditingLeagues)} className={SECTION_LINK}>
              {isEditingLeagues ? "Done" : "Leave a league"}
            </button>
          )}
        </div>

        {leaguesLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }, (_, i) => <SkeletonBlock key={i} className="h-10" />)}
          </div>
        ) : leaguesError ? (
          <div role="alert" className="flex flex-wrap items-center gap-x-4 text-sm text-red-700">
            We couldn't load your leagues.
            <button type="button" onClick={() => refetchLeagues()} className={TEXT_LINK}>Try again</button>
          </div>
        ) : !leagues?.length ? (
          <p className="text-sm text-gray-600">You're not in any leagues yet.</p>
        ) : (
          <ul className="-mb-3 divide-y divide-gray-200">
            {leagues.map((league) => (
              <LeagueRow
                key={league.id}
                league={league}
                isEditing={isEditingLeagues}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
