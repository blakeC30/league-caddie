/**
 * CreateLeague — new league setup page.
 *
 * Lets the user choose a name, plan, rules and tournament schedule before the
 * league is created. Upcoming tournaments are pre-selected with their suggested
 * multipliers (majors = 2×, The Players = 1.5×, others = 1×).
 * Most of it can be changed later from the Manage page.
 */

import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { leaguesApi, stripeApi, type Tournament } from "../api/endpoints";
import { useTournaments } from "../hooks/usePick";
import { useStripePricing } from "../hooks/useLeague";
import { useAppConfig } from "../hooks/useAppConfig";
import { useAuthStore } from "../store/authStore";
import { fmtTournamentName, formatDate, isoWeekKey, suggestedMultiplier } from "../utils";
import { LoadError } from "../components/LoadError";
import { MultiplierPicker } from "../components/manage/MultiplierPicker";
import { SkeletonBlock, TournamentListSkeleton } from "../components/Skeleton";
import { BUTTON, BUTTON_SECONDARY, CARD, FOCUS, INPUT, PAGE_TITLE, SECTION_TITLE, TEXT_LINK } from "../styles";

const MAX_PENALTY = 500000;
const clampPenalty = (value: string) => Math.min(MAX_PENALTY, parseInt(value, 10) || 0);
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export function CreateLeague() {
  const navigate = useNavigate();
  const { data: appConfig } = useAppConfig();
  const user = useAuthStore((s) => s.user);

  useEffect(() => {
    document.title = "Start a league — League Caddie";
  }, []);

  const [name, setName] = useState("");
  const [noPick, setNoPick] = useState("50000");
  const [autoAccept, setAutoAccept] = useState(false);
  const [selectedTier, setSelectedTier] = useState("standard");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const { data: pricingTiers = [], isLoading: pricingLoading, refetch: refetchPricing } = useStripePricing();
  const { data: allTournaments, isError: scheduleError, refetch: refetchSchedule } = useTournaments();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [multipliers, setMultipliers] = useState<Record<string, number>>({});
  const initializedRef = useRef(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [showFinished, setShowFinished] = useState(false);

  // Pre-select only upcoming (scheduled) tournaments; exclude completed/in-progress.
  useEffect(() => {
    if (allTournaments && !initializedRef.current) {
      setSelectedIds(
        new Set(allTournaments.filter((t) => t.status === "scheduled").map((t) => t.id))
      );
      setMultipliers(Object.fromEntries(allTournaments.map((t) => [t.id, suggestedMultiplier(t.name)])));
      initializedRef.current = true;
    }
  }, [allTournaments]);

  // Tournaments in date order, grouped by YYYY-MM for the month headers.
  const byMonth = new Map<string, Tournament[]>();
  // Selected tournaments per ISO week. Two in one week block submission. Kept
  // separate from the months because a week can start in one and end in the next.
  const selectedByWeek = new Map<string, Tournament[]>();
  const sorted = [...(allTournaments ?? [])].sort((a, b) => a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name));
  const finishedCount = sorted.filter((t) => t.status === "completed").length;
  for (const t of sorted) {
    const month = t.start_date.slice(0, 7);
    // A selected one always shows, so hiding the finished ones can't hide part of the schedule.
    if (showFinished || t.status !== "completed" || selectedIds.has(t.id)) byMonth.set(month, [...(byMonth.get(month) ?? []), t]);
    if (selectedIds.has(t.id)) {
      const week = isoWeekKey(t.start_date);
      selectedByWeek.set(week, [...(selectedByWeek.get(week) ?? []), t]);
    }
  }
  const hasConflicts = [...selectedByWeek.values()].some((ts) => ts.length > 1);

  // "11 tournaments, June to August"
  const selected = sorted.filter((t) => selectedIds.has(t.id));
  const monthName = (t: Tournament) => new Date(`${t.start_date}T12:00:00`).toLocaleString("en-US", { month: "long" });
  const months = selected.length ? [...new Set([monthName(selected[0]), monthName(selected[selected.length - 1])])].join(" to ") : "";
  const scheduleSummary = `${selected.length} ${selected.length === 1 ? "tournament" : "tournaments"}${months && `, ${months}`}`;

  const needsPlan = !user?.is_platform_admin; // platform admins get a free Elite plan
  const plan = pricingTiers.find((t) => t.tier === selectedTier);

  // What still stops the league from being created, or null when it can go ahead.
  const blocker =
    !name.trim() ? "Give your league a name to continue."
    : needsPlan && !plan ? (pricingLoading ? "Loading plans…" : "Choose a plan to continue.")
    : !allTournaments ? (scheduleError ? "Load the schedule to continue." : "Loading the schedule…")
    : selectedIds.size === 0 ? "Select at least one tournament to continue."
    : hasConflicts ? "Keep one tournament in each highlighted week to continue."
    : null;

  function toggleTournament(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function setMultiplierFor(id: string, value: number) {
    setMultipliers((prev) => ({ ...prev, [id]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (blocker) return;
    setError("");
    setLoading(true);

    const schedule = [...selectedIds].map((id) => ({
      tournament_id: id,
      multiplier: multipliers[id] ?? null,
    }));
    const penalty = clampPenalty(noPick);

    try {
      if (user?.is_platform_admin) {
        // Platform admins skip Stripe — create league directly with free Elite purchase.
        const league = await leaguesApi.create(name.trim(), penalty, autoAccept);
        await leaguesApi.updateTournaments(league.id, schedule);
        navigate(`/leagues/${league.id}`);
      } else {
        localStorage.setItem("pendingLeagueSchedule", JSON.stringify(schedule));
        const { url } = await stripeApi.createLeagueCheckout(name.trim(), penalty, selectedTier, autoAccept);
        window.location.href = url;
      }
    } catch {
      setError("Your league couldn't be created. Try again.");
      setLoading(false);
    }
  }

  if (appConfig?.league_creation_restricted && !user?.is_platform_admin) {
    return <Navigate to="/leagues" replace />;
  }

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div className="space-y-2">
        <h1 className={PAGE_TITLE}>Start a league</h1>
        <p className="text-sm text-gray-600">
          {needsPlan ? "Name it, choose a plan and set the schedule." : "Name it and set the schedule."} You can change most of this later.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        <section className={`${CARD} space-y-1.5`}>
          <label htmlFor="leagueName" className={`block ${SECTION_TITLE}`}>League name</label>
          <input
            id="leagueName"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
            className={INPUT}
          />
          {name.length >= 40 && <p className="text-sm text-gray-600 text-right tabular-nums">{name.length}/50</p>}
        </section>

        {needsPlan && (
          <section className={`${CARD} space-y-4`}>
            <div className="space-y-1">
              <h2 id="plan-title" className={SECTION_TITLE}>League plan</h2>
              <p className="text-sm text-gray-600">
                Every plan has every feature. Choose by the size of your group. You can move up later if more people join.
              </p>
            </div>
            {pricingLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 4 }, (_, i) => <SkeletonBlock key={i} className="h-16" />)}
              </div>
            ) : pricingTiers.length === 0 ? (
              <div role="alert" className="flex flex-wrap items-center gap-x-4 text-sm text-red-700">
                Plans couldn't be loaded.
                <button type="button" onClick={() => refetchPricing()} className={TEXT_LINK}>Try again</button>
              </div>
            ) : (
              <div role="radiogroup" aria-labelledby="plan-title" className="space-y-2">
                {pricingTiers.map((tier) => (
                  <label
                    key={tier.tier}
                    className={`flex items-center gap-2 sm:gap-3 rounded-lg border px-3 sm:px-4 py-3 cursor-pointer transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-green-800 ${
                      selectedTier === tier.tier ? "border-green-800 ring-1 ring-green-800" : "border-gray-300 hover:border-gray-500"
                    }`}
                  >
                    <input
                      type="radio"
                      name="plan"
                      value={tier.tier}
                      checked={selectedTier === tier.tier}
                      onChange={() => setSelectedTier(tier.tier)}
                      className="h-4 w-4 shrink-0 accent-green-800 outline-none"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-semibold text-gray-900 capitalize">{tier.tier}</span>
                      <span className="block text-sm text-gray-600">Up to {tier.member_limit.toLocaleString()} members</span>
                    </span>
                    <span className="text-right tabular-nums">
                      <span className="block font-display text-lg font-bold leading-tight text-gray-900">{dollars(tier.amount_cents)}</span>
                      <span className="block text-sm text-gray-600">as low as {dollars(tier.amount_cents / tier.member_limit)} each</span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </section>
        )}

        <section className={`${CARD} space-y-5`}>
          <h2 className={SECTION_TITLE}>Rules</h2>
          <div className="space-y-1.5">
            <label htmlFor="noPick" className="block text-sm font-medium text-gray-900">No-pick penalty</label>
            <div className="relative w-40">
              <span className="absolute inset-y-0 left-3 flex items-center text-base text-gray-600" aria-hidden="true">-$</span>
              {/* Not INPUT: it needs room on the left for the sign. */}
              <input
                id="noPick"
                type="text"
                inputMode="numeric"
                aria-describedby="noPickHelp"
                value={noPick}
                onChange={(e) => setNoPick(e.target.value.replace(/[^0-9]/g, ""))}
                onBlur={() => setNoPick(String(clampPenalty(noPick)))}
                className={`w-full min-h-11 bg-white border border-gray-400 rounded-lg pl-8 pr-3 text-base text-gray-900 ${FOCUS}`}
              />
            </div>
            <p id="noPickHelp" className="text-sm text-gray-600">Points lost for each missed week. Up to $500,000.</p>
          </div>
          <label className="flex items-start gap-3 min-h-11 cursor-pointer">
            <input
              type="checkbox"
              checked={autoAccept}
              onChange={(e) => setAutoAccept(e.target.checked)}
              className={`mt-0.5 h-4 w-4 shrink-0 accent-green-800 ${FOCUS}`}
            />
            <span>
              <span className="block text-sm font-medium text-gray-900">Let people in automatically</span>
              <span className="block text-sm text-gray-600">Anyone with the invite link joins without your approval.</span>
            </span>
          </label>
        </section>

        <section className={`${CARD} space-y-5`}>
          <div className="space-y-1">
            <h2 className={SECTION_TITLE}>Schedule</h2>
            <p className="text-sm text-gray-600">
              Upcoming tournaments are already selected. Uncheck any you don't want. Majors start at 2× points and
              The Players at 1.5×. You can change this later, until playoff picks open.
            </p>
          </div>

          {/* Sticky so it stays visible while scrolling the schedule */}
          {hasConflicts && (
            <p role="status" className="sticky top-2 z-10 bg-stone-100 border border-gray-300 text-gray-900 text-sm px-4 py-3 rounded-lg">
              <strong>Some weeks have two tournaments.</strong> Keep one in each highlighted week.
            </p>
          )}

          {scheduleError ? (
            <LoadError what="the schedule" onRetry={refetchSchedule} />
          ) : !allTournaments ? (
            <TournamentListSkeleton />
          ) : !scheduleOpen && !hasConflicts ? (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="font-semibold text-gray-900">{scheduleSummary}</p>
              <button type="button" onClick={() => setScheduleOpen(true)} className={BUTTON_SECONDARY}>Change schedule</button>
            </div>
          ) : (
            <>
            {finishedCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-gray-600">
                {finishedCount} finished {finishedCount === 1 ? "tournament" : "tournaments"}
                <button type="button" aria-expanded={showFinished} aria-label={`${showFinished ? "Hide" : "Show"} finished tournaments`} onClick={() => setShowFinished(!showFinished)} className={BUTTON_SECONDARY}>
                  {showFinished ? "Hide" : "Show"}
                </button>
              </div>
            )}
            {[...byMonth].map(([month, monthTournaments]) => (
              <div key={month}>
                <h3 className="text-sm font-semibold text-gray-900 pb-2">
                  {new Date(month + "-15").toLocaleString("en-US", { month: "long", year: "numeric" })}
                </h3>
                <ul className="border-t border-gray-200 divide-y divide-gray-200">
                  {monthTournaments.map((t) => {
                    const checked = selectedIds.has(t.id);
                    const sameWeek = selectedByWeek.get(isoWeekKey(t.start_date)) ?? [];
                    const conflict = checked && sameWeek.length > 1;
                    return (
                      <li key={t.id} className={conflict ? "bg-stone-100 px-2 -mx-2" : ""}>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 min-h-14 max-sm:py-2">
                          <label className="flex-1 basis-56 min-w-0 flex items-center gap-3 min-h-11 py-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => { setScheduleOpen(true); toggleTournament(t.id); }}
                              className={`h-4 w-4 shrink-0 accent-green-800 ${FOCUS}`}
                            />
                            <span className="flex-1 min-w-0 sm:flex sm:items-baseline sm:justify-between sm:gap-4">
                              <span className={`block text-sm ${checked ? "text-gray-900" : "text-gray-600"}`}>{fmtTournamentName(t.name)}</span>
                              <span className="block shrink-0 text-sm text-gray-600">
                                {formatDate(t.start_date)}
                                {t.status === "completed" ? ", finished" : t.status === "in_progress" ? ", live now" : ""}
                              </span>
                            </span>
                          </label>
                          {checked && (
                            <div className="max-sm:pl-7">
                              <MultiplierPicker
                                tournamentName={fmtTournamentName(t.name)}
                                value={multipliers[t.id] ?? suggestedMultiplier(t.name)}
                                onChange={(m) => setMultiplierFor(t.id, m)}
                              />
                            </div>
                          )}
                        </div>
                        {conflict && sameWeek[sameWeek.length - 1] === t && (
                          <p className="pb-3 text-sm text-gray-900">
                            Keep one: {sameWeek.map((w) => fmtTournamentName(w.name)).join(" or ")}.
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            </>
          )}
        </section>

        <div className="space-y-3">
          {needsPlan && plan && (
            <p className="text-sm text-gray-600">
              <span className="font-semibold text-gray-900">
                <span className="capitalize">{plan.tier}</span> plan, {dollars(plan.amount_cents)} for the season.
              </span>{" "}
              Tax may be added at checkout.
            </p>
          )}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {blocker && <p className="text-sm font-medium text-gray-900">{blocker}</p>}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button type="submit" disabled={loading || !!blocker} className={BUTTON}>
              {needsPlan
                ? loading ? "Opening payment…" : "Continue to payment"
                : loading ? "Creating…" : "Create league"}
            </button>
            <Link to="/leagues" className={TEXT_LINK}>Cancel</Link>
          </div>
        </div>
      </form>
    </div>
  );
}
