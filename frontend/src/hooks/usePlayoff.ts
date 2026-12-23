/**
 * usePlayoff — React Query hooks for playoff endpoints.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BracketOut,
  MyPlayoffPodOut,
  PlayoffConfigCreate,
  PlayoffConfigUpdate,
  PlayoffDraftStatus,
  PlayoffPickOut,
  PlayoffPreference,
  PlayoffRoundOut,
  PlayoffConfigOut,
  playoffApi,
} from "../api/endpoints";
import { useAuthStore } from "../store/authStore";
import { useSeason } from "./useLeague";

// ── Config ──────────────────────────────────────────────────────────────────

export function usePlayoffConfig(leagueId: string) {
  const season = useSeason();
  return useQuery({
    queryKey: ["playoffConfig", leagueId, season],
    queryFn: () => playoffApi.getConfig(leagueId, season),
    enabled: !!leagueId,
    retry: false, // 404 = no config yet; don't retry
  });
}

export function useCreatePlayoffConfig(leagueId: string) {
  const qc = useQueryClient();
  return useMutation<PlayoffConfigOut, Error, PlayoffConfigCreate>({
    mutationFn: (data: PlayoffConfigCreate) => playoffApi.createConfig(leagueId, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["playoffConfig", leagueId] }),
  });
}

export function useUpdatePlayoffConfig(leagueId: string) {
  const qc = useQueryClient();
  return useMutation<PlayoffConfigOut, Error, PlayoffConfigUpdate>({
    mutationFn: (data: PlayoffConfigUpdate) => playoffApi.updateConfig(leagueId, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["playoffConfig", leagueId] }),
  });
}

// ── Bracket ──────────────────────────────────────────────────────────────────

export function useBracket(leagueId: string) {
  const season = useSeason();
  return useQuery({
    queryKey: ["playoffBracket", leagueId, season],
    queryFn: () => playoffApi.getBracket(leagueId, season),
    enabled: !!leagueId,
    retry: false, // 404 = no bracket yet
    staleTime: 30_000,         // 30 sec — draft activity updates the bracket
    refetchInterval: 60_000,   // auto-refresh while draft is active
  });
}

/**
 * "Semifinal against Chris A." or "Round 1 against 3 others" for this week's playoff round, or the
 * round alone when the member isn't in it. Undefined outside a playoff week and before the bracket loads.
 */
export function usePlayoffMatch(leagueId: string): string | undefined {
  const userId = useAuthStore((s) => s.user?.id);
  const { data: pod } = useMyPlayoffPod(leagueId);
  const { data: bracket } = useBracket(leagueId);
  const round = pod?.is_playoff_week ? bracket?.rounds.find((r) => r.tournament_id === pod.tournament_id) : undefined;
  if (!round) return undefined;
  const name = ["Final", "Semifinal", "Quarterfinal"][bracket!.rounds.length - round.round_number] ?? `Round ${round.round_number}`;
  const others = round.pods.find((p) => p.members.some((m) => m.user_id === userId))?.members.filter((m) => m.user_id !== userId) ?? [];
  if (others.length === 0) return name;
  return `${name} against ${others.length === 1 ? others[0].display_name : `${others.length} others`}`;
}

// ── Round management ─────────────────────────────────────────────────────────

export function useOpenRoundDraft(leagueId: string) {
  const qc = useQueryClient();
  return useMutation<PlayoffRoundOut, Error, number>({
    mutationFn: (roundId: number) => playoffApi.openDraft(leagueId, roundId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["playoffBracket", leagueId] }),
  });
}

export function useScoreRound(leagueId: string) {
  const qc = useQueryClient();
  return useMutation<PlayoffRoundOut, Error, number>({
    mutationFn: (roundId: number) => playoffApi.scoreRound(leagueId, roundId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["playoffBracket", leagueId] }),
  });
}

export function useAdvanceBracket(leagueId: string) {
  const qc = useQueryClient();
  return useMutation<BracketOut, Error, number>({
    mutationFn: (roundId: number) => playoffApi.advance(leagueId, roundId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["playoffBracket", leagueId] }),
  });
}

export function useResolveRoundDraft(leagueId: string) {
  const qc = useQueryClient();
  return useMutation<PlayoffRoundOut, Error, number>({
    mutationFn: (roundId: number) => playoffApi.resolveDraft(leagueId, roundId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["playoffBracket", leagueId] });
    },
  });
}

// ── Draft preferences ─────────────────────────────────────────────────────────

export function usePodDetail(leagueId: string, podId: number | null) {
  return useQuery({
    queryKey: ["playoffPod", leagueId, podId],
    queryFn: () => playoffApi.getPod(leagueId, podId!),
    enabled: !!leagueId && podId !== null,
  });
}

export function usePodDraftStatus(leagueId: string, podId: number | null) {
  return useQuery({
    queryKey: ["playoffDraftStatus", leagueId, podId],
    queryFn: () => playoffApi.getDraftStatus(leagueId, podId!),
    enabled: !!leagueId && podId !== null,
    staleTime: 30_000,
    refetchInterval: (query) => {
      // Poll every 30 sec while draft window is open
      const data = query.state.data as PlayoffDraftStatus | undefined;
      return data?.round_status === "drafting" ? 30_000 : false;
    },
  });
}

export function useMyPreferences(leagueId: string, podId: number | null) {
  return useQuery({
    queryKey: ["playoffPreferences", leagueId, podId],
    queryFn: () => playoffApi.getPreferences(leagueId, podId!),
    enabled: !!leagueId && podId !== null,
  });
}

export function useSubmitPreferences(leagueId: string, podId: number) {
  const qc = useQueryClient();
  return useMutation<PlayoffPreference[], Error, string[]>({
    mutationFn: (golfer_ids: string[]) => playoffApi.submitPreferences(leagueId, podId, golfer_ids),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["playoffPreferences", leagueId, podId] });
      qc.invalidateQueries({ queryKey: ["playoffDraftStatus", leagueId, podId] });
    },
  });
}

// ── Admin override ────────────────────────────────────────────────────────────

export function useOverridePlayoffResult(leagueId: string) {
  const qc = useQueryClient();
  return useMutation<{ detail: string }, Error, { pod_id: number; winner_user_id: string }>({
    mutationFn: (data: { pod_id: number; winner_user_id: string }) =>
      playoffApi.overrideResult(leagueId, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["playoffBracket", leagueId] }),
  });
}

export function useRevisePlayoffPick(leagueId: string) {
  const qc = useQueryClient();
  return useMutation<PlayoffPickOut, Error, { pickId: string; golferId: string | null }>({
    mutationFn: ({ pickId, golferId }) => playoffApi.revisePick(leagueId, pickId, golferId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["playoffBracket", leagueId] }),
  });
}

export function useAdminCreatePlayoffPick(leagueId: string) {
  const qc = useQueryClient();
  return useMutation<
    PlayoffPickOut,
    Error,
    { podId: number; userId: string; draftSlot: number; golferId: string }
  >({
    mutationFn: ({ podId, userId, draftSlot, golferId }) =>
      playoffApi.adminCreatePick(leagueId, podId, userId, draftSlot, golferId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["playoffBracket", leagueId] }),
  });
}

export function useMyPlayoffPod(leagueId: string) {
  const season = useSeason();
  return useQuery({
    queryKey: ["myPlayoffPod", leagueId],
    queryFn: () => playoffApi.getMyPod(leagueId),
    enabled: !!leagueId && !season, // This week's match; a past season has none
    retry: false,
    staleTime: 30_000,
    refetchInterval: (q) => {
      const data = q.state.data as MyPlayoffPodOut | undefined;
      return data?.round_status === "drafting" ? 30_000 : false;
    },
  });
}

export function useMyPlayoffPicks(leagueId: string) {
  const season = useSeason();
  return useQuery({
    queryKey: ["myPlayoffPicks", leagueId, season],
    queryFn: () => playoffApi.getMyPicks(leagueId, season),
    enabled: !!leagueId,
    retry: false,
    staleTime: 60_000,
  });
}

// Re-export types so pages don't need to import from two places
export type {
  BracketOut,
  MyPlayoffPodOut,
  PlayoffConfigCreate,
  PlayoffConfigUpdate,
  PlayoffConfigOut,
  PlayoffDraftStatus,
  PlayoffPickOut,
  PlayoffPickSummary,
  PlayoffPodMemberDraft,
  PlayoffPodMemberOut,
  PlayoffPodOut,
  PlayoffPreference,
  PlayoffRoundOut,
  PlayoffTournamentPickOut,
} from "../api/endpoints";
