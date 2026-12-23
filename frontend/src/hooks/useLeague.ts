/**
 * useLeague — React Query hooks for league data.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { leaguesApi, stripeApi, usersApi } from "../api/endpoints";
import { useAuthStore } from "../store/authStore";
import { useAppConfig } from "./useAppConfig";
import type { LeagueEmailOut, LeaguePurchaseEvent, LeaguePurchaseStatus, PricingTier, SendLeagueEmailRequest } from "../api/endpoints";

/** The past season being looked at, from `?season=2026`. Undefined for the league's latest season. */
export function useSeason(): number | undefined {
  const [params] = useSearchParams();
  return Number(params.get("season")) || undefined;
}

/** Makes links inside a league. They stay in the past season being looked at, if there is one. */
export function useLeagueLink(leagueId: string) {
  const season = useSeason();
  return (path = "") =>
    `/leagues/${leagueId}${path}${season ? `${path.includes("?") ? "&" : "?"}season=${season}` : ""}`;
}

export function useLeagueSummaries() {
  return useQuery({
    queryKey: ["leagueSummaries"],
    queryFn: () => usersApi.leagueSummaries(),
  });
}

/** Seasons the user finished in leagues they have left. */
export function usePastLeagues() {
  return useQuery({
    queryKey: ["pastLeagues"],
    queryFn: usersApi.pastLeagues,
  });
}

/** Whether the user is in 5 leagues, counting requests. A league whose season is over doesn't count. */
export function useAtLeagueCap(): boolean {
  const { data: leagues } = useMyLeagues();
  const { data: requests } = useMyRequests();
  const { data: config } = useAppConfig();
  const year = config?.season_on_sale ?? new Date().getFullYear();
  const playing = leagues?.filter((l) => l.season_year === null || l.season_year >= year) ?? [];
  return playing.length + (requests?.length ?? 0) >= 5;
}

/** The years this league played before its latest season, newest first. */
export function usePastSeasons(leagueId: string) {
  return useQuery({
    queryKey: ["pastSeasons", leagueId],
    queryFn: () => leaguesApi.pastSeasons(leagueId),
    enabled: !!leagueId,
  });
}

/** Whether the league's season is over and its next one can start. */
export function useRenewal(leagueId: string, enabled = true) {
  return useQuery({
    queryKey: ["renewal", leagueId],
    queryFn: () => leaguesApi.renewal(leagueId),
    enabled: !!leagueId && enabled,
  });
}

export function useRenewFree(leagueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => leaguesApi.renew(leagueId),
    onSuccess: () => qc.invalidateQueries(), // Everything in the league is about the new season now
  });
}

export function useMyLeagues() {
  return useQuery({
    queryKey: ["myLeagues"],
    queryFn: usersApi.myLeagues,
  });
}

export function useLeague(leagueId: string) {
  const season = useSeason();
  return useQuery({
    queryKey: ["league", leagueId, season],
    queryFn: () => leaguesApi.get(leagueId, season),
    enabled: !!leagueId,
  });
}

export function useUpdateLeague(leagueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { name?: string; no_pick_penalty?: number; accepting_requests?: boolean; auto_accept_requests?: boolean }) =>
      leaguesApi.update(leagueId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["league", leagueId] });
      qc.invalidateQueries({ queryKey: ["myLeagues"] });
      qc.invalidateQueries({ queryKey: ["leagueSummaries"] });
      qc.invalidateQueries({ queryKey: ["pendingRequests", leagueId] });
    },
  });
}

/** Who is in the league now. For the people in a past season, use useRoster. */
export function useLeagueMembers(leagueId: string) {
  const season = useSeason();
  return useQuery({
    queryKey: ["leagueMembers", leagueId],
    queryFn: () => leaguesApi.members(leagueId),
    enabled: !!leagueId && !season,
  });
}

/**
 * Whether the signed-in user manages this league. Undefined until it is known, false in a past season.
 * The member list is refused (402) while a league has no plan, so the summaries answer then.
 */
export function useIsManager(leagueId: string): boolean | undefined {
  const userId = useAuthStore((s) => s.user?.id);
  const season = useSeason();
  const { data: members, isError } = useLeagueMembers(leagueId);
  const { data: summaries } = useQuery({
    queryKey: ["leagueSummaries"],
    queryFn: () => usersApi.leagueSummaries(),
    enabled: isError,
  });
  if (season) return false; // A past season can't be changed
  if (members) return members.some((m) => m.user_id === userId && m.role === "manager");
  return summaries && (summaries.find((s) => s.league_id === leagueId)?.is_manager ?? false);
}

export function useCreateLeague() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      name,
      no_pick_penalty,
    }: {
      name: string;
      no_pick_penalty?: number;
    }) => leaguesApi.create(name, no_pick_penalty),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["myLeagues"] });
      qc.invalidateQueries({ queryKey: ["leagueSummaries"] });
    },
  });
}

export function useJoinPreview(inviteCode: string) {
  return useQuery({
    queryKey: ["joinPreview", inviteCode],
    queryFn: () => leaguesApi.joinPreview(inviteCode),
    enabled: !!inviteCode,
    retry: false, // Don't retry 404s (invalid invite code)
  });
}

export function useJoinByCode() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (inviteCode: string) => leaguesApi.joinByCode(inviteCode),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["myLeagues"] });
      qc.invalidateQueries({ queryKey: ["leagueSummaries"] });
      qc.invalidateQueries({ queryKey: ["myRequests"] });
    },
  });
}

export function useCancelMyRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (leagueId: string) => leaguesApi.cancelMyRequest(leagueId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["myRequests"] }),
  });
}

export function useMyRequests() {
  return useQuery({
    queryKey: ["myRequests"],
    queryFn: leaguesApi.myRequests,
  });
}

export function useUpdateMemberRole(leagueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: "manager" | "member" }) =>
      leaguesApi.updateMemberRole(leagueId, userId, role),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["leagueMembers", leagueId] }),
  });
}

export function useRemoveMember(leagueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => leaguesApi.removeMember(leagueId, userId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leagueMembers", leagueId] });
      qc.invalidateQueries({ queryKey: ["renewal", leagueId] });
    },
  });
}

export function useLeaveLeague() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (leagueId: string) => leaguesApi.leave(leagueId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["myLeagues"] });
      qc.invalidateQueries({ queryKey: ["leagueSummaries"] });
      qc.invalidateQueries({ queryKey: ["pastLeagues"] });
    },
  });
}

export function useDeleteLeague() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (leagueId: string) => leaguesApi.delete(leagueId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["myLeagues"] });
      qc.invalidateQueries({ queryKey: ["leagueSummaries"] });
    },
  });
}

export function useLeagueTournaments(leagueId: string) {
  const season = useSeason();
  return useQuery({
    queryKey: ["leagueTournaments", leagueId, season],
    queryFn: () => leaguesApi.getTournaments(leagueId, season),
    enabled: !!leagueId,
  });
}

export function useUpdateLeagueTournaments(leagueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tournaments: { tournament_id: string; multiplier: number | null }[]) =>
      leaguesApi.updateTournaments(leagueId, tournaments),
    onSuccess: () => {
      // Invalidate everything that derives from points_earned — the backend
      // re-scores all completed picks when the schedule/multipliers change.
      qc.invalidateQueries({ queryKey: ["leagueTournaments", leagueId] });
      qc.invalidateQueries({ queryKey: ["standings", leagueId] });
      qc.invalidateQueries({ queryKey: ["myPicks", leagueId] });
      qc.invalidateQueries({ queryKey: ["allPicks", leagueId] });
      qc.invalidateQueries({ queryKey: ["tournamentPicksSummary", leagueId] });
      qc.invalidateQueries({ queryKey: ["myLeagues"] });
      qc.invalidateQueries({ queryKey: ["leagueSummaries"] });
    },
  });
}

export function usePendingRequests(leagueId: string) {
  return useQuery({
    queryKey: ["pendingRequests", leagueId],
    queryFn: () => leaguesApi.pendingRequests(leagueId),
    enabled: !!leagueId,
  });
}

export function useApproveRequest(leagueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => leaguesApi.approveRequest(leagueId, userId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pendingRequests", leagueId] });
      qc.invalidateQueries({ queryKey: ["leagueMembers", leagueId] });
      qc.invalidateQueries({ queryKey: ["renewal", leagueId] });
    },
  });
}

export function useDenyRequest(leagueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => leaguesApi.denyRequest(leagueId, userId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pendingRequests", leagueId] }),
  });
}

export function useLeaguePurchase(leagueId: string) {
  return useQuery<LeaguePurchaseStatus | null>({
    queryKey: ["leaguePurchase", leagueId],
    queryFn: () => leaguesApi.getPurchase(leagueId),
    enabled: !!leagueId,
  });
}

export function useStripePricing() {
  return useQuery<PricingTier[]>({
    queryKey: ["stripePricing"],
    queryFn: stripeApi.getPricing,
    staleTime: 1000 * 60 * 60, // pricing rarely changes — cache for 1 hour
  });
}

export function usePurchaseEvents(leagueId: string) {
  return useQuery<LeaguePurchaseEvent[]>({
    queryKey: ["purchaseEvents", leagueId],
    queryFn: () => leaguesApi.getPurchaseEvents(leagueId),
    enabled: !!leagueId,
  });
}

export interface RosterMember {
  user_id: string;
  display_name: string;
  first_name: string;
  last_name: string;
  email: string | null;
  role: string;
  joined_at: string;
}

export function useRoster(leagueId: string) {
  const season = useSeason();
  return useQuery<RosterMember[]>({
    queryKey: ["roster", leagueId, season],
    queryFn: () => api.get(`/leagues/${leagueId}/roster`, { params: { season } }).then((r) => r.data),
    enabled: !!leagueId,
  });
}

export function useSendLeagueEmail(leagueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: SendLeagueEmailRequest) =>
      leaguesApi.sendEmail(leagueId, data),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leagueEmails", leagueId] });
    },
  });
}

export function useLeagueEmails(leagueId: string) {
  return useQuery<LeagueEmailOut[]>({
    queryKey: ["leagueEmails", leagueId],
    queryFn: () => leaguesApi.getEmails(leagueId),
    enabled: !!leagueId,
  });
}
