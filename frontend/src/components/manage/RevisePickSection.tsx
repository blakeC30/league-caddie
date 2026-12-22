import { useEffect, useRef, useState } from "react";
import type { LeagueMember, LeagueTournamentOut, PlayoffConfigOut } from "../../api/endpoints";
import { useAdminOverridePick, useAllGolfers, useMemberPickContext } from "../../hooks/usePick";
import { fmtTournamentName } from "../../utils";
import { BUTTON, CARD, SECTION_TITLE } from "../../styles";
import { DropdownSelect } from "./shared";

export interface RevisePickSectionProps {
  leagueId: string;
  members: LeagueMember[] | undefined;
  leagueTournaments: LeagueTournamentOut[] | undefined;
  playoffConfig: PlayoffConfigOut | undefined;
}

export function RevisePickSection({
  leagueId,
  members,
  leagueTournaments,
  playoffConfig,
}: RevisePickSectionProps) {
  const { data: allGolfers, isLoading: isLoadingGolfers } = useAllGolfers();
  const overridePick = useAdminOverridePick(leagueId);
  const savedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(savedTimerRef.current), []);

  const [revisePickTournamentId, setRevisePickTournamentId] = useState<string | null>(null);
  const [revisePickMemberId, setRevisePickMemberId] = useState<string | null>(null);
  const [revisePickGolferId, setRevisePickGolferId] = useState<string>("none");
  const [reviseSaved, setReviseSaved] = useState(false);

  // Fetch lightweight context for the selected member + tournament.
  // Returns the existing pick and used golfers — no need to load all 15,000 picks.
  const { data: pickContext } = useMemberPickContext(
    leagueId,
    revisePickMemberId,
    revisePickTournamentId,
  );

  // Reset state when the user changes tournament or member selection.
  useEffect(() => {
    if (!revisePickTournamentId || !revisePickMemberId) {
      setRevisePickGolferId("none");
      return;
    }
    overridePick.reset();
    setReviseSaved(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revisePickTournamentId, revisePickMemberId]);

  // Pre-fill the golfer dropdown when context loads (separate from reset).
  useEffect(() => {
    if (pickContext && !reviseSaved) {
      setRevisePickGolferId(pickContext.existing_golfer_id ?? "none");
    }
  }, [pickContext?.existing_golfer_id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Detect no-repeat violation using server-provided used golfers list.
  const duplicatePickConflict = (() => {
    if (!revisePickMemberId || revisePickGolferId === "none" || !pickContext) return null;
    const conflict = pickContext.used_golfers.find(
      (g) => g.golfer_id === revisePickGolferId,
    );
    if (!conflict) return null;
    const member = members?.find((m) => m.user_id === revisePickMemberId);
    return {
      memberName: member?.user.display_name ?? "This member",
      golferName: conflict.golfer_name,
      tournamentName: fmtTournamentName(conflict.tournament_name),
    };
  })();

  async function handleSaveRevisePick() {
    if (!revisePickTournamentId || !revisePickMemberId || duplicatePickConflict) return;
    await overridePick.mutateAsync({
      user_id: revisePickMemberId,
      tournament_id: revisePickTournamentId,
      golfer_id: revisePickGolferId === "none" ? null : revisePickGolferId,
    });
    setReviseSaved(true);
    clearTimeout(savedTimerRef.current);
    savedTimerRef.current = setTimeout(() => setReviseSaved(false), 4000);
  }

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="space-y-1">
        <h2 className={SECTION_TITLE}>Correct a pick</h2>
        <p className="text-sm text-gray-600">
          {playoffConfig?.status === "active"
            ? "Locked. The playoffs have started, so regular season picks can't change."
            : "Set or change a member's pick once a tournament has started. You can do this until the last regular season tournament ends."}
        </p>
      </div>

      {playoffConfig?.status !== "active" && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <DropdownSelect
              label="Tournament"
              value={revisePickTournamentId ?? ""}
              onChange={(val) => { setRevisePickTournamentId(val || null); setRevisePickGolferId("none"); setReviseSaved(false); }}
              placeholder="Select tournament…"
              options={
                leagueTournaments
                  ?.filter((t) => t.status !== "scheduled")
                  .slice()
                  .sort((a, b) => b.start_date.localeCompare(a.start_date))
                  .map((t) => ({
                    value: t.id,
                    label: fmtTournamentName(t.name),
                    badge: t.status === "in_progress" ? "Live" : "Final",
                    badgeColor: t.status === "in_progress"
                      ? "bg-green-100 text-green-900"
                      : undefined,
                  })) ?? []
              }
            />
            <DropdownSelect
              label="Member"
              value={revisePickMemberId ?? ""}
              onChange={(val) => { setRevisePickMemberId(val || null); setReviseSaved(false); }}
              placeholder="Select member…"
              options={
                members
                  ?.filter((m) => m.status === "approved")
                  .slice()
                  .sort((a, b) =>
                    a.user.display_name
                      .trim()
                      .localeCompare(b.user.display_name.trim(), undefined, { sensitivity: "base" })
                  )
                  .map((m) => ({ value: m.user_id, label: m.user.display_name })) ?? []
              }
            />
            <DropdownSelect
              label="Golfer"
              value={revisePickGolferId}
              onChange={(val) => { setRevisePickGolferId(val); setReviseSaved(false); }}
              placeholder="Select golfer…"
              disabled={!revisePickTournamentId || !revisePickMemberId || isLoadingGolfers}
              options={[
                { value: "none", label: "No pick" },
                ...(allGolfers
                  ?.slice()
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((g) => ({ value: g.id, label: g.name })) ?? []),
              ]}
            />
          </div>

          {duplicatePickConflict && (
            <p role="alert" className="text-sm text-red-700">
              {duplicatePickConflict.memberName} already used {duplicatePickConflict.golferName} at the{" "}
              {duplicatePickConflict.tournamentName}. Each golfer can only be used once a season.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleSaveRevisePick}
              disabled={
                !revisePickTournamentId ||
                !revisePickMemberId ||
                overridePick.isPending ||
                !!duplicatePickConflict ||
                revisePickGolferId === (pickContext?.existing_golfer_id ?? "none")
              }
              className={BUTTON}
            >
              {overridePick.isPending ? "Saving…" : "Save pick"}
            </button>
            {reviseSaved && !overridePick.isPending && (
              <p role="status" className="text-sm font-medium text-green-800">Pick saved.</p>
            )}
            {overridePick.isError && (
              <p role="alert" className="text-sm text-red-700">
                {(overridePick.error as { response?: { data?: { detail?: string } } } | null)?.response?.data?.detail ??
                  "The pick wasn't saved. Try again."}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
