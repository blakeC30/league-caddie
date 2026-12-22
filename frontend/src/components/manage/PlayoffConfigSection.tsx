import { useEffect, useMemo, useRef, useState } from "react";
import type { BracketOut, GolferInField, LeagueMember, PlayoffConfigOut } from "../../api/endpoints";
import {
  useCreatePlayoffConfig,
  useUpdatePlayoffConfig,
  useRevisePlayoffPick,
  useAdminCreatePlayoffPick,
} from "../../hooks/usePlayoff";
import { BUTTON, BUTTON_SECONDARY, CARD, SECTION_TITLE, SECTION_LINK } from "../../styles";
import { fmtTournamentName } from "../../utils";
import { choiceClass, REQUIRED_ROUNDS } from "./constants";
import { DropdownSelect, type ConfirmModalState } from "./shared";

type DraftStyle = PlayoffConfigOut["draft_style"];

const DRAFT_STYLES: Record<DraftStyle, { label: string; description: string }> = {
  snake: { label: "Snake", description: "Order reverses each time" },
  linear: { label: "Linear", description: "Same order each time" },
  top_seed_priority: { label: "Top seed priority", description: "Highest seed always picks first" },
};

export interface PlayoffConfigSectionProps {
  leagueId: string;
  playoffConfig: PlayoffConfigOut | undefined;
  playoffConfigNotFound: boolean;
  bracket: BracketOut | undefined;
  members: LeagueMember[] | undefined;
  eligibleFutureTournaments: number;
  playoffFullyLocked: boolean;
  poInProgressRound: BracketOut["rounds"][number] | null;
  poReviseField: GolferInField[] | undefined;
  poReviseFieldLoading: boolean;
  onConfirm: (modal: ConfirmModalState) => void;
}

export function PlayoffConfigSection({
  leagueId,
  playoffConfig,
  playoffConfigNotFound,
  bracket,
  members,
  eligibleFutureTournaments,
  playoffFullyLocked,
  poInProgressRound,
  poReviseField,
  poReviseFieldLoading,
  onConfirm,
}: PlayoffConfigSectionProps) {
  const createPlayoffConfig = useCreatePlayoffConfig(leagueId);
  const updatePlayoffConfig = useUpdatePlayoffConfig(leagueId);
  const revisePlayoffPick = useRevisePlayoffPick(leagueId);
  const adminCreatePlayoffPick = useAdminCreatePlayoffPick(leagueId);

  const [playoffEditing, setPlayoffEditing] = useState(false);
  const [playoffSize, setPlayoffSize] = useState(0);
  const [draftStyle, setDraftStyle] = useState<DraftStyle>("snake");
  const [picksPerRound, setPicksPerRound] = useState<number[]>([]);
  const [playoffSaved, setPlayoffSaved] = useState(false);
  const [playoffSaveError, setPlayoffSaveError] = useState("");

  // Revise playoff pick state
  const [poReviseUserId, setPoReviseUserId] = useState<string | null>(null);
  const [poRevisePickId, setPoRevisePickId] = useState<string | null>(null);
  const [poReviseGolferId, setPoReviseGolferId] = useState<string>("none");
  const [poReviseSaved, setPoReviseSaved] = useState(false);
  const poSavedTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(poSavedTimerRef.current), []);

  const playoffInitializedRef = useRef(false);
  useEffect(() => {
    if (playoffConfig && !playoffInitializedRef.current) {
      setPlayoffSize(playoffConfig.playoff_size);
      setDraftStyle(playoffConfig.draft_style);
      setPicksPerRound(playoffConfig.picks_per_round);
      playoffInitializedRef.current = true;
    }
  }, [playoffConfig]);

  const requiredPlayoffTournaments = REQUIRED_ROUNDS[playoffSize] ?? 0;
  const approvedCount = members?.filter((m) => m.status === "approved").length ?? 0;

  function handlePlayoffSizeChange(newSize: number) {
    setPlayoffSize(newSize);
    if (newSize === 0) {
      setPicksPerRound([]);
    } else {
      const n = REQUIRED_ROUNDS[newSize] ?? 1;
      setPicksPerRound((prev) => {
        if (prev.length === n) return prev;
        if (prev.length < n) {
          const fill = Math.min(2, Math.max(1, prev[prev.length - 1] ?? 2));
          return [...prev, ...Array(n - prev.length).fill(fill)];
        }
        return prev.slice(0, n);
      });
    }
    setPlayoffSaved(false);
  }

  function handleCancelPlayoff() {
    if (playoffConfig) {
      setPlayoffSize(playoffConfig.playoff_size);
      setDraftStyle(playoffConfig.draft_style);
      setPicksPerRound(playoffConfig.picks_per_round);
    } else {
      setPlayoffSize(0);
      setDraftStyle("snake");
      setPicksPerRound([]);
    }
    setPlayoffSaveError("");
    setPlayoffEditing(false);
  }

  async function handleSavePlayoff() {
    setPlayoffSaveError("");
    if (playoffSize === 0) {
      if (playoffConfig) {
        try {
          await updatePlayoffConfig.mutateAsync({ playoff_size: 0 });
        } catch (e) {
          const msg = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
          setPlayoffSaveError(msg ?? "The playoff settings weren't saved. Try again.");
          return;
        }
      }
      setPlayoffEditing(false);
      return;
    }
    if ((!playoffConfig || playoffConfig.status === "pending") && eligibleFutureTournaments < requiredPlayoffTournaments) {
      setPlayoffSaveError(
        `${playoffSize} members need ${requiredPlayoffTournaments} upcoming tournament${requiredPlayoffTournaments !== 1 ? "s" : ""}. Your schedule has ${eligibleFutureTournaments}. Add more to the schedule first.`
      );
      return;
    }
    try {
      if (!playoffConfig) {
        await createPlayoffConfig.mutateAsync({
          playoff_size: playoffSize,
          draft_style: draftStyle,
          picks_per_round: picksPerRound,
        });
      } else if (playoffConfig.status === "pending") {
        await updatePlayoffConfig.mutateAsync({
          playoff_size: playoffSize,
          draft_style: draftStyle,
          picks_per_round: picksPerRound,
        });
      } else {
        await updatePlayoffConfig.mutateAsync({ picks_per_round: picksPerRound });
      }
      setPlayoffSaved(true);
      setPlayoffEditing(false);
    } catch (e) {
      const msg = (e as { response?: { data?: { detail?: string } } })?.response?.data?.detail;
      setPlayoffSaveError(msg ?? "The playoff settings weren't saved. Try again.");
    }
  }

  const poReviseRound = poInProgressRound;

  // All distinct pod members in the selected round
  const poReviseMembers = useMemo(() => {
    if (!poReviseRound) return [];
    const seen = new Set<string>();
    const result: { userId: string; displayName: string }[] = [];
    for (const pod of poReviseRound.pods) {
      for (const m of pod.members) {
        if (!seen.has(m.user_id)) {
          seen.add(m.user_id);
          result.push({ userId: m.user_id, displayName: m.display_name });
        }
      }
    }
    return result.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [poReviseRound]);

  // Picks belonging to the selected member in the selected round.
  const poRevisePickOptions = useMemo(() => {
    if (!poReviseRound || !poReviseUserId) return [];

    let podId: number | null = null;
    const existingPicks: { id: string; draft_slot: number; golfer_id: string; golfer_name: string }[] = [];

    for (const pod of poReviseRound.pods) {
      for (const member of pod.members) {
        if (member.user_id === poReviseUserId) {
          podId = pod.id;
          for (const p of pod.picks) {
            if (p.pod_member_id === member.id) {
              existingPicks.push({ id: p.id, draft_slot: p.draft_slot, golfer_id: p.golfer_id, golfer_name: p.golfer_name });
            }
          }
        }
      }
    }

    if (podId === null) return [];

    const roundIdx = poReviseRound.round_number - 1;
    const ppr = bracket?.playoff_config?.picks_per_round ?? [];
    const expectedSlots = ppr[roundIdx] ?? 1;

    const sortedPicks = [...existingPicks].sort((a, b) => a.draft_slot - b.draft_slot);
    const usedSlots = new Set(sortedPicks.map((p) => p.draft_slot));

    const allPodSlots = Array.from({ length: (poReviseRound.pods.find((p) => p.id === podId)?.members.length ?? 2) * expectedSlots }, (_, j) => j + 1);
    const otherMemberSlots = new Set(
      (poReviseRound.pods.find((p) => p.id === podId)?.picks ?? [])
        .filter((p) => p.pod_member_id !== (poReviseRound.pods.find((pp) => pp.id === podId)?.members.find((m) => m.user_id === poReviseUserId)?.id))
        .map((p) => p.draft_slot)
    );
    const availableSlots = allPodSlots.filter((s) => !usedSlots.has(s) && !otherMemberSlots.has(s));

    return Array.from({ length: expectedSlots }, (_, i) => {
      const existing = sortedPicks[i];
      if (existing) {
        return { id: existing.id, draft_slot: existing.draft_slot, golfer_id: existing.golfer_id, golfer_name: existing.golfer_name, isVirtual: false };
      }
      const virtualSlot = availableSlots[i - sortedPicks.length] ?? (i + 1);
      return { id: `new:${podId}:${virtualSlot}`, draft_slot: virtualSlot, golfer_id: null as string | null, golfer_name: null as string | null, isVirtual: true };
    });
  }, [poReviseRound, poReviseUserId, bracket]);

  // Golfer IDs already picked by other members in the same pod
  const poTakenGolferIds = useMemo(() => {
    if (!poReviseRound || !poReviseUserId) return new Set<string>();
    for (const pod of poReviseRound.pods) {
      const myMember = pod.members.find((m) => m.user_id === poReviseUserId);
      if (!myMember) continue;
      const taken = new Set<string>();
      for (const pick of pod.picks) {
        if (pick.pod_member_id !== myMember.id && pick.golfer_id) {
          taken.add(pick.golfer_id);
        }
      }
      return taken;
    }
    return new Set<string>();
  }, [poReviseRound, poReviseUserId]);

  // Pre-fill golfer dropdown when pick selection changes (not after save)
  useEffect(() => {
    if (poReviseSaved) return; // Don't reset after a successful save
    const currentPick = poRevisePickOptions.find((p) => p.id === poRevisePickId);
    setPoReviseGolferId(currentPick ? (currentPick.golfer_id ?? "none") : "none");
    revisePlayoffPick.reset();
    adminCreatePlayoffPick.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poRevisePickId]);

  // Auto-select the in-progress round
  useEffect(() => {
    setPoReviseUserId(null);
  }, [poInProgressRound?.id]);

  // Reset picks when member changes
  useEffect(() => {
    setPoRevisePickId(null);
    setPoReviseGolferId("none");
    setPoReviseSaved(false);
  }, [poReviseUserId]);

  async function handleSavePoRevisePick() {
    if (!poRevisePickId) return;
    if (poReviseGolferId === "none" && poRevisePickId.startsWith("new:")) return;
    if (poRevisePickId.startsWith("new:")) {
      const [, podIdStr, draftSlotStr] = poRevisePickId.split(":");
      await adminCreatePlayoffPick.mutateAsync({
        podId: Number(podIdStr),
        userId: poReviseUserId!,
        draftSlot: Number(draftSlotStr),
        golferId: poReviseGolferId,
      });
    } else {
      await revisePlayoffPick.mutateAsync({ pickId: poRevisePickId, golferId: poReviseGolferId === "none" ? null : poReviseGolferId });
    }
    setPoReviseSaved(true);
    clearTimeout(poSavedTimerRef.current);
    poSavedTimerRef.current = setTimeout(() => setPoReviseSaved(false), 4000);
  }

  const beforeStart = !playoffConfig || playoffConfig.status === "pending";
  const saving = createPlayoffConfig.isPending || updatePlayoffConfig.isPending;
  const alreadyOn = (playoffConfig?.playoff_size ?? 0) > 0;
  const row = `flex gap-2 sm:gap-4 py-3.5 ${playoffEditing ? "flex-col sm:flex-row" : "justify-between sm:justify-start"}`;
  const savingPick = revisePlayoffPick.isPending || adminCreatePlayoffPick.isPending;

  return (
    <section className={`${CARD} space-y-4`}>
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className={SECTION_TITLE}>Playoffs</h2>
          <p className="text-sm text-gray-600">
            The top of the standings play off in a bracket. The last tournaments on your schedule become the rounds.
          </p>
        </div>
        {!playoffEditing && !playoffFullyLocked && (playoffConfig || playoffConfigNotFound) && (
          <button
            type="button"
            aria-label="Edit playoffs"
            onClick={() => { setPlayoffEditing(true); setPlayoffSaved(false); }}
            className={SECTION_LINK}
          >
            Edit
          </button>
        )}
      </div>

      {!playoffEditing && playoffFullyLocked && (
        <p className="text-sm text-gray-600">Locked. Every round has started, so there is nothing left to change.</p>
      )}

      {/* Schedule-lock warning */}
      {playoffEditing && playoffSize > 0 && beforeStart && (
        <p className="text-sm px-4 py-3 rounded-lg bg-stone-100 text-gray-900">
          <strong>Check your schedule first.</strong> When picks open for the first playoff round, the schedule locks for the rest of the season.
        </p>
      )}

      {!playoffEditing && playoffSize === 0 ? (
        (playoffConfig || playoffConfigNotFound) && (
          <p className="text-sm text-gray-900">No playoffs set up. The highest season total wins.</p>
        )
      ) : (
        <div className="[&>:last-child]:pb-0 border-t border-gray-200 divide-y divide-gray-200 text-sm">
          {/* Playoff size */}
          <div className={row}>
            <span className="text-gray-600 sm:w-52 shrink-0">Members in the playoffs</span>
            {playoffEditing && beforeStart ? (
              <div className="space-y-2">
                <div className="flex gap-2 flex-wrap">
                  {[0, 2, 4, 8, 16, 32].map((size) => (
                    <button
                      key={size}
                      type="button"
                      disabled={size > approvedCount && approvedCount > 0}
                      aria-pressed={playoffSize === size}
                      onClick={() => handlePlayoffSizeChange(size)}
                      className={choiceClass(playoffSize === size)}
                    >
                      {size === 0 ? "No playoffs" : size}
                    </button>
                  ))}
                </div>
                {approvedCount > 0 && approvedCount < 32 && (
                  <p className="text-gray-600">Your league has {approvedCount} member{approvedCount !== 1 ? "s" : ""}, so bigger brackets are off.</p>
                )}
              </div>
            ) : (
              <div>
                <p className="font-medium text-gray-900">{playoffSize === 0 ? "No playoffs" : playoffSize}</p>
                {playoffEditing && <p className="text-gray-600">Can't change once the playoffs have started.</p>}
              </div>
            )}
          </div>

          {/* Draft order */}
          {playoffSize > 0 && (
            <div className={row}>
              <span className="text-gray-600 sm:w-52 shrink-0">Draft order</span>
              {playoffEditing && beforeStart ? (
                <div role="radiogroup" aria-label="Draft order">
                  {(Object.keys(DRAFT_STYLES) as DraftStyle[]).map((style) => (
                    <label key={style} className="flex items-center gap-3 min-h-11 cursor-pointer">
                      <input
                        type="radio"
                        name="draftStyle"
                        value={style}
                        checked={draftStyle === style}
                        onChange={() => { setDraftStyle(style); setPlayoffSaved(false); }}
                        className="h-5 w-5 shrink-0 accent-green-800"
                      />
                      <span>
                        <span className="block font-medium text-gray-900">{DRAFT_STYLES[style].label}</span>
                        <span className="block text-gray-600">{DRAFT_STYLES[style].description}</span>
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <div>
                  <p className="font-medium text-gray-900">{DRAFT_STYLES[draftStyle].label}</p>
                  {playoffEditing && <p className="text-gray-600">Can't change once the playoffs have started.</p>}
                </div>
              )}
            </div>
          )}

          {/* Golfers per round */}
          {playoffSize > 0 && picksPerRound.map((picks, i) => (
            <div key={i} className={row}>
              <span className="text-gray-600 sm:w-52 shrink-0">Golfers each, round {i + 1}</span>
              {playoffEditing && (beforeStart || bracket?.rounds[i]?.status === "pending") ? (
                <div className="flex gap-2">
                  {[1, 2].map((n) => (
                    <button
                      key={n}
                      type="button"
                      aria-label={`${n} in round ${i + 1}`}
                      aria-pressed={picks === n}
                      onClick={() => {
                        setPicksPerRound((prev) => prev.map((v, j) => j === i ? n : v));
                        setPlayoffSaved(false);
                      }}
                      className={choiceClass(picks === n)}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              ) : (
                <div>
                  <p className="font-medium text-gray-900">{picks}</p>
                  {playoffEditing && <p className="text-gray-600">Can't change once rankings have opened for this round.</p>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Too few tournaments */}
      {playoffSize > 0 && (playoffEditing || playoffConfig) && playoffConfig?.status !== "active" && eligibleFutureTournaments < requiredPlayoffTournaments && (
        <p className="text-sm px-4 py-3 rounded-lg bg-stone-100 text-gray-900">
          <strong>{playoffSize} members need {requiredPlayoffTournaments} upcoming tournament{requiredPlayoffTournaments !== 1 ? "s" : ""}.</strong>{" "}
          Your schedule has {eligibleFutureTournaments}. Add more to the schedule first.
        </p>
      )}

      {playoffSaveError && <p role="alert" className="text-sm text-red-700">{playoffSaveError}</p>}
      {playoffEditing && (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => {
              if (playoffSize > 0 && beforeStart) {
                onConfirm({
                  title: alreadyOn ? "Save playoff settings?" : "Turn on playoffs?",
                  message: "When picks open for the first playoff round, the schedule locks for the rest of the season. Make sure every tournament you want is on it.",
                  confirmLabel: alreadyOn ? "Save settings" : "Turn on playoffs",
                  onConfirm: handleSavePlayoff,
                });
              } else {
                handleSavePlayoff();
              }
            }}
            disabled={saving || (playoffConfig?.status !== "active" && playoffSize > 0 && eligibleFutureTournaments < requiredPlayoffTournaments)}
            className={BUTTON}
          >
            {saving ? "Saving…" : "Save playoff settings"}
          </button>
          <button type="button" onClick={handleCancelPlayoff} className={BUTTON_SECONDARY}>
            Cancel
          </button>
        </div>
      )}
      {playoffSaved && !playoffEditing && (
        <p role="status" className="text-sm font-medium text-green-800">Playoff settings saved.</p>
      )}

      {/* Correct a playoff pick — shown once the bracket is seeded */}
      {playoffConfig?.status === "active" && (
        <div className="pt-4 border-t border-gray-200 space-y-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-gray-900">Correct a playoff pick</h3>
            <p className="text-sm text-gray-600">You can do this while a playoff tournament is being played.</p>
          </div>

          {poInProgressRound && (
            <>
              <p className="text-sm font-medium text-gray-900">
                Round {poInProgressRound.round_number}
                {poInProgressRound.tournament_name && `, ${fmtTournamentName(poInProgressRound.tournament_name)}`}
              </p>

              <div className="grid sm:grid-cols-3 gap-3">
                <DropdownSelect
                  label="Member"
                  value={poReviseUserId ?? ""}
                  onChange={(val) => setPoReviseUserId(val || null)}
                  placeholder="Select member…"
                  options={poReviseMembers.map((m) => ({ value: m.userId, label: m.displayName }))}
                />
                <DropdownSelect
                  label="Pick"
                  value={poRevisePickId ?? ""}
                  onChange={(val) => setPoRevisePickId(val || null)}
                  placeholder="Select pick…"
                  disabled={!poReviseUserId}
                  options={poRevisePickOptions.map((p, i) => ({
                    value: p.id,
                    label: `Pick ${i + 1}: ${p.golfer_name ?? "empty"}`,
                  }))}
                />
                <DropdownSelect
                  label="Golfer"
                  value={poReviseGolferId}
                  onChange={(val) => { setPoReviseGolferId(val); setPoReviseSaved(false); }}
                  placeholder="Select golfer…"
                  disabled={!poRevisePickId || poReviseFieldLoading}
                  options={[
                    { value: "none", label: "No pick" },
                    ...(poReviseField
                      ?.slice()
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .filter((g) => !poTakenGolferIds.has(g.id))
                      .map((g) => ({ value: g.id, label: g.name })) ?? []),
                  ]}
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleSavePoRevisePick}
                  disabled={
                    !poRevisePickId ||
                    (poReviseGolferId === "none" && poRevisePickId.startsWith("new:")) ||
                    savingPick ||
                    (!poRevisePickId?.startsWith("new:") &&
                      poReviseGolferId === (poRevisePickOptions.find((p) => p.id === poRevisePickId)?.golfer_id ?? ""))
                  }
                  className={BUTTON}
                >
                  {savingPick ? "Saving…" : "Save pick"}
                </button>
                {poReviseSaved && !savingPick && (
                  <p role="status" className="text-sm font-medium text-green-800">Pick saved.</p>
                )}
                {(revisePlayoffPick.isError || adminCreatePlayoffPick.isError) && (
                  <p role="alert" className="text-sm text-red-700">
                    {(revisePlayoffPick.error as { response?: { data?: { detail?: string } } } | null)?.response?.data?.detail ??
                      (adminCreatePlayoffPick.error as { response?: { data?: { detail?: string } } } | null)?.response?.data?.detail ??
                      "The pick wasn't saved. Try again."}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
