/**
 * ManageLeague — league manager panel.
 *
 * Members management (role changes, removal), join request approval,
 * tournament schedule selection, and league settings editing.
 * Non-managers are redirected to the league dashboard.
 */

import { useEffect, useMemo, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import {
  useLeague,
  useLeagueMembers,
  useLeaguePurchase,
  useLeagueTournaments,
  usePendingRequests,
  usePurchaseEvents,
  useStripePricing,
} from "../hooks/useLeague";
import { useTournaments, useTournamentField } from "../hooks/usePick";
import {
  useBracket,
  usePlayoffConfig,
} from "../hooks/usePlayoff";
import { useAuthStore } from "../store/authStore";
import { REQUIRED_ROUNDS } from "../components/manage/constants";
import { type ConfirmModalState } from "../components/manage/shared";
import { Modal } from "../components/Modal";
import { BUTTON, BUTTON_SECONDARY, FOCUS, PAGE_TITLE } from "../styles";
import {
  InviteLinkSection,
  LeagueSettingsSection,
  JoinRequestsSection,
  MembersSection,
  TournamentScheduleSection,
  PlayoffConfigSection,
  RevisePickSection,
  SendEmailSection,
  LeaguePlanSection,
  DangerZoneSection,
} from "../components/manage";

export function ManageLeague() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const currentUser = useAuthStore((s) => s.user);

  const { data: league } = useLeague(leagueId!);

  useEffect(() => {
    document.title = "Manage league — League Caddie";
  }, []);
  const { data: members, isLoading } = useLeagueMembers(leagueId!);

  const { data: pendingRequests } = usePendingRequests(leagueId!);

  const [confirmModal, setConfirmModal] = useState<ConfirmModalState | null>(null);

  // ---------------------------------------------------------------------------
  // Tournament schedule data
  // ---------------------------------------------------------------------------

  const { data: allTournaments } = useTournaments();
  const { data: leagueTournaments, isLoading: scheduleLoading } = useLeagueTournaments(leagueId!);

  const hasInProgressTournament = (leagueTournaments ?? []).some(
    (t) => t.status === "in_progress"
  );

  // The next upcoming scheduled tournament — the current week's pick tournament.
  const nextUpcomingTournamentId = (() => {
    const scheduled = (allTournaments ?? [])
      .filter((t) => t.status === "scheduled")
      .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name));
    return scheduled[0]?.id ?? null;
  })();

  // Eligible future tournaments from SAVED schedule (for playoff section advisory).
  const eligibleFutureTournaments = useMemo(
    () => {
      const allScheduled = (leagueTournaments ?? []).filter((t) => t.status === "scheduled");
      return allScheduled.filter(
        (t) => hasInProgressTournament || t.id !== nextUpcomingTournamentId
      ).length;
    },
    [leagueTournaments, nextUpcomingTournamentId, hasInProgressTournament]
  );

  // Track editing state from TournamentScheduleSection for cross-section computations
  const [editingSelectedIds, setEditingSelectedIds] = useState<Set<string>>(new Set());
  const [, setEditingMultipliers] = useState<Record<string, number>>({});

  // Eligible future tournaments from EDITING state (for schedule save blocking).
  const editingEligibleFutureTournaments = useMemo(
    () => {
      const allScheduled = (allTournaments ?? []).filter((t) => editingSelectedIds.has(t.id) && t.status === "scheduled");
      return allScheduled.filter(
        (t) => hasInProgressTournament || t.id !== nextUpcomingTournamentId
      ).length;
    },
    [allTournaments, editingSelectedIds, nextUpcomingTournamentId, hasInProgressTournament]
  );

  // ---------------------------------------------------------------------------
  // Playoff data
  // ---------------------------------------------------------------------------
  const { data: playoffConfig, isError: playoffConfigNotFound } = usePlayoffConfig(leagueId!);
  const { data: bracket } = useBracket(leagueId!);

  // True when the first playoff round's pick window has opened.
  const isScheduleLocked = useMemo(() => {
    if (!playoffConfig || playoffConfig.playoff_size === 0) return false;
    return playoffConfig.status !== "pending";
  }, [playoffConfig]);

  // True when the config is active and every round has moved past "pending".
  const playoffFullyLocked = useMemo(
    () =>
      !!playoffConfig &&
      playoffConfig.status !== "pending" &&
      (bracket?.rounds ?? []).every((r) => r.status !== "pending"),
    [playoffConfig, bracket]
  );

  const hasPlayoffScheduleError = useMemo(() => {
    if (!playoffConfig || playoffConfig.status !== "pending") return false;
    const effectiveSize = playoffConfig.playoff_size;
    if (effectiveSize === 0) return false;
    const required = REQUIRED_ROUNDS[effectiveSize] ?? 0;
    return required > 0 && editingEligibleFutureTournaments < required;
  }, [playoffConfig, editingEligibleFutureTournaments]);

  // Same map for the SAVED schedule (non-editing display).
  const savedPlayoffRoundMap = useMemo((): Map<string, number> => {
    if (bracket?.rounds?.length) {
      return new Map(
        bracket.rounds
          .filter((r) => r.tournament_id != null)
          .map((r) => [r.tournament_id!, r.round_number])
      );
    }
    if (!playoffConfig || playoffConfig.playoff_size === 0) return new Map();
    const required = REQUIRED_ROUNDS[playoffConfig.playoff_size] ?? 0;
    if (required === 0) return new Map();
    const allScheduled = (leagueTournaments ?? [])
      .filter((t) => t.status === "scheduled")
      .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.name.localeCompare(b.name));
    const candidates = allScheduled.filter(
      (t) => hasInProgressTournament || t.id !== nextUpcomingTournamentId
    );
    const playoffSlice = candidates.slice(-required);
    return new Map(playoffSlice.map((t, i) => [t.id, i + 1]));
  }, [bracket, leagueTournaments, playoffConfig, nextUpcomingTournamentId, hasInProgressTournament]);

  // The one round whose tournament is currently in progress.
  const poInProgressRound = useMemo(
    () => (bracket?.rounds ?? []).find((r) => r.tournament_status === "in_progress") ?? null,
    [bracket]
  );

  const poReviseTournamentId = poInProgressRound?.tournament_id ?? undefined;
  const { data: poReviseField, isLoading: poReviseFieldLoading } = useTournamentField(poReviseTournamentId);

  // ---------------------------------------------------------------------------
  // Billing data
  // ---------------------------------------------------------------------------
  const { data: purchase, isError: purchaseFailed } = useLeaguePurchase(leagueId!);
  const { data: pricingTiers, isError: pricingFailed } = useStripePricing();
  const { data: purchaseEvents = [] } = usePurchaseEvents(leagueId!);

  // ---------------------------------------------------------------------------
  // Auth guard
  // ---------------------------------------------------------------------------
  const myMembership = members?.find((m) => m.user_id === currentUser?.id);
  const isManager = myMembership?.role === "manager";

  if (!isLoading && members !== undefined && !isManager) {
    return <Navigate to={`/leagues/${leagueId}`} replace />;
  }

  // These two move up when they need the manager. The key keeps their state when they move.
  const joinRequests = (
    <JoinRequestsSection
      key="requests"
      league={league}
      leagueId={leagueId!}
      pendingRequests={pendingRequests}
      onConfirm={setConfirmModal}
    />
  );
  const leaguePlan = (
    <LeaguePlanSection
      key="plan"
      leagueId={leagueId!}
      purchase={purchase}
      purchaseFailed={purchaseFailed}
      pricingTiers={pricingTiers}
      pricingFailed={pricingFailed}
      purchaseEvents={purchaseEvents}
      onConfirm={setConfirmModal}
    />
  );
  const someoneWaiting = !!pendingRequests?.length;
  const needsPlan = purchase !== undefined && !purchase?.paid_at;

  return (
    <div className="space-y-6">
      {confirmModal && (
        <Modal title={confirmModal.title} onClose={() => setConfirmModal(null)}>
          <p className="text-sm text-gray-600">{confirmModal.message}</p>
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={() => setConfirmModal(null)} className={BUTTON_SECONDARY}>
              Cancel
            </button>
            <button
              type="button"
              onClick={() => { confirmModal.onConfirm(); setConfirmModal(null); }}
              className={
                confirmModal.danger
                  ? `inline-flex items-center justify-center min-h-11 px-5 bg-red-700 hover:bg-red-800 text-white text-sm font-semibold rounded-lg transition-colors ${FOCUS}`
                  : BUTTON
              }
            >
              {confirmModal.confirmLabel}
            </button>
          </div>
        </Modal>
      )}

      <div className="space-y-1">
        <h1 className={PAGE_TITLE}>Manage league</h1>
        <p className="text-sm text-gray-600 break-words">{league?.name}</p>
      </div>

      {isManager && needsPlan && leaguePlan}
      {isManager && someoneWaiting && joinRequests}
      {isManager && league && <InviteLinkSection league={league} />}
      {isManager && !someoneWaiting && joinRequests}

      <MembersSection
        leagueId={leagueId!}
        members={members}
        isLoading={isLoading}
        isManager={!!isManager}
        currentUser={currentUser}
        purchase={purchase}
        onConfirm={setConfirmModal}
      />

      {isManager && (
        <>
          <TournamentScheduleSection
            leagueId={leagueId!}
            allTournaments={allTournaments}
            leagueTournaments={leagueTournaments}
            isLoading={scheduleLoading}
            isScheduleLocked={isScheduleLocked}
            playoffConfig={playoffConfig}
            hasInProgressTournament={hasInProgressTournament}
            nextUpcomingTournamentId={nextUpcomingTournamentId}
            savedPlayoffRoundMap={savedPlayoffRoundMap}
            hasPlayoffScheduleError={hasPlayoffScheduleError}
            editingEligibleFutureTournaments={editingEligibleFutureTournaments}
            onSelectedIdsChange={setEditingSelectedIds}
            onMultipliersChange={setEditingMultipliers}
          />
          <PlayoffConfigSection
            leagueId={leagueId!}
            playoffConfig={playoffConfig}
            playoffConfigNotFound={playoffConfigNotFound}
            bracket={bracket}
            members={members}
            eligibleFutureTournaments={eligibleFutureTournaments}
            playoffFullyLocked={playoffFullyLocked}
            poInProgressRound={poInProgressRound}
            poReviseField={poReviseField}
            poReviseFieldLoading={poReviseFieldLoading}
            onConfirm={setConfirmModal}
          />
          <LeagueSettingsSection league={league} leagueId={leagueId!} />
          <RevisePickSection
            leagueId={leagueId!}
            members={members}
            leagueTournaments={leagueTournaments}
            playoffConfig={playoffConfig}
          />
          <SendEmailSection leagueId={leagueId!} members={members} />
        </>
      )}

      {isManager && !needsPlan && leaguePlan}
      {isManager && <DangerZoneSection league={league} leagueId={leagueId!} />}
    </div>
  );
}
