"""
Users router — /users/*

Endpoints:
  GET   /users/me                  Return the current user's profile
  PATCH /users/me                  Update display name
  GET   /users/me/leagues          Return all leagues the current user belongs to
  GET   /users/me/league-summaries Batch league summaries for Leagues page
"""

import logging
import uuid
from datetime import date

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload, selectinload

from app.database import get_db
from app.dependencies import get_current_user
from app.models import (
    League,
    LeagueMember,
    LeagueMemberStatus,
    LeagueTournament,
    Pick,
    PlayoffConfig,
    PlayoffDraftPreference,
    PlayoffPick,
    PlayoffPod,
    PlayoffPodMember,
    PlayoffRound,
    Season,
    SeasonMember,
    Tournament,
    TournamentStatus,
    User,
)
from app.schemas.league import LeagueOut, PastLeagueOut
from app.schemas.user import (
    LeagueSummaryOut,
    LeagueSummaryPick,
    LeagueSummaryPlayoffPick,
    LeagueSummaryTournament,
    UserOut,
    UserUpdate,
)
from app.services.picks import all_r1_teed_off as _all_r1_teed_off
from app.services.scoring import calculate_standings

log = logging.getLogger(__name__)

router = APIRouter(prefix="/users", tags=["users"])


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.patch("/me", response_model=UserOut)
def update_me(
    body: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if body.display_name is not None:
        current_user.display_name = body.display_name
    if body.first_name is not None:
        current_user.first_name = body.first_name
    if body.last_name is not None:
        current_user.last_name = body.last_name
    if body.pick_reminders_enabled is not None:
        current_user.pick_reminders_enabled = body.pick_reminders_enabled
    db.commit()
    db.refresh(current_user)
    log.info("User profile updated: user=%s", current_user.id)
    return current_user


@router.get("/me/leagues", response_model=list[LeagueOut])
def get_my_leagues(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return all leagues where the current user is an approved member."""
    memberships = (
        db.query(LeagueMember)
        .filter_by(user_id=current_user.id, status=LeagueMemberStatus.APPROVED.value)
        .options(joinedload(LeagueMember.league))
        .order_by(LeagueMember.joined_at)
        .all()
    )
    return [m.league for m in memberships]


@router.get("/me/past-leagues", response_model=list[PastLeagueOut])
def get_my_past_leagues(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Seasons the user finished in leagues they are no longer in, newest first."""
    rows = (
        db.query(League.id, League.name, Season.year)
        .join(Season, Season.league_id == League.id)
        .join(SeasonMember, SeasonMember.season_id == Season.id)
        .filter(
            SeasonMember.user_id == current_user.id,
            ~db.query(LeagueMember)
            .filter(
                LeagueMember.league_id == League.id,
                LeagueMember.user_id == current_user.id,
                LeagueMember.status == LeagueMemberStatus.APPROVED.value,
            )
            .exists(),
        )
        .order_by(Season.year.desc(), League.name)
        .all()
    )
    return [PastLeagueOut(league_id=r.id, name=r.name, season_year=r.year) for r in rows]


@router.get("/me/league-summaries", response_model=list[LeagueSummaryOut])
def get_league_summaries(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Batch endpoint returning league summary data for the Leagues page.

    Replaces 9 independent API calls per LeagueCard with a single request.
    """
    log.debug("League summaries requested: user=%s", current_user.id)
    # 1. Get all approved memberships
    memberships = (
        db.query(LeagueMember)
        .filter_by(user_id=current_user.id, status=LeagueMemberStatus.APPROVED.value)
        .options(joinedload(LeagueMember.league))
        .order_by(LeagueMember.joined_at)
        .all()
    )

    if not memberships:
        return []

    league_ids = [m.league_id for m in memberships]
    leagues_by_id: dict[uuid.UUID, League] = {m.league.id: m.league for m in memberships}

    # 2. Get active seasons for all leagues
    seasons = (
        db.query(Season).filter(Season.league_id.in_(league_ids), Season.is_active.is_(True)).all()
    )
    season_by_league: dict[uuid.UUID, Season] = {s.league_id: s for s in seasons}
    # Before the batch loads below: a cache miss commits, which expires every loaded
    # object and would make each one reload with its own query.
    standings_by_league = {
        league_id: calculate_standings(db, leagues_by_id[league_id], season)
        for league_id, season in season_by_league.items()
    }

    # 3. Get all league tournaments for all leagues (batch)
    league_tournaments = (
        db.query(LeagueTournament)
        .filter(LeagueTournament.league_id.in_(league_ids))
        .options(joinedload(LeagueTournament.tournament))
        .all()
    )
    league_tournaments = [
        lt
        for lt in league_tournaments
        if (season := season_by_league.get(lt.league_id))
        and lt.tournament.start_date.year == season.year
    ]

    # Group by league_id
    lt_by_league: dict[uuid.UUID, list[LeagueTournament]] = {}
    for lt in league_tournaments:
        lt_by_league.setdefault(lt.league_id, []).append(lt)

    # 4. Global tournament state (query ONCE)
    global_in_progress = (
        db.query(Tournament).filter(Tournament.status == TournamentStatus.IN_PROGRESS.value).all()
    )

    global_scheduled = (
        db.query(Tournament)
        .filter(Tournament.status == TournamentStatus.SCHEDULED.value)
        .order_by(Tournament.start_date.asc())
        .all()
    )
    globally_next_start_date = global_scheduled[0].start_date if global_scheduled else None

    # All non-completed global tournaments for the "preceding tournament" check
    all_global_non_completed = (
        db.query(Tournament)
        .filter(Tournament.status != TournamentStatus.COMPLETED.value)
        .order_by(Tournament.start_date.asc())
        .all()
    )

    # 5. Batch-load picks for all leagues
    season_ids = [s.id for s in seasons]
    all_picks: list[Pick] = []
    if season_ids:
        all_picks = (
            db.query(Pick)
            .filter(
                Pick.league_id.in_(league_ids),
                Pick.season_id.in_(season_ids),
                Pick.user_id == current_user.id,
            )
            .options(joinedload(Pick.golfer), joinedload(Pick.tournament))
            .all()
        )

    # Index picks by (league_id, tournament_id)
    picks_by_lt: dict[tuple[uuid.UUID, uuid.UUID], Pick] = {}
    for p in all_picks:
        picks_by_lt[(p.league_id, p.tournament_id)] = p

    # 6. Batch-load playoff configs
    playoff_configs: list[PlayoffConfig] = []
    if season_ids:
        playoff_configs = (
            db.query(PlayoffConfig)
            .filter(
                PlayoffConfig.league_id.in_(league_ids),
                PlayoffConfig.season_id.in_(season_ids),
            )
            .all()
        )
    config_by_league: dict[uuid.UUID, PlayoffConfig] = {c.league_id: c for c in playoff_configs}
    config_ids = [c.id for c in playoff_configs]

    # 6a. Batch-load every playoff round for these configs (avoids N+1 per league)
    config_rounds: list[PlayoffRound] = []
    if config_ids:
        config_rounds = (
            db.query(PlayoffRound).filter(PlayoffRound.playoff_config_id.in_(config_ids)).all()
        )
    all_playoff_rounds = [
        pr for pr in config_rounds if pr.status in ("pending", "drafting", "locked")
    ]
    # Seeding creates every round up front, so the highest-numbered one is the final.
    final_by_config: dict[uuid.UUID, PlayoffRound] = {}
    for pr in sorted(config_rounds, key=lambda pr: pr.round_number):
        final_by_config[pr.playoff_config_id] = pr

    # 6b. Leagues with a completed tournament still waiting for prize money or scoring.
    # Same earnings gate as standings, run once per tournament however many leagues share
    # it, and only for recent ones: the gate always passes after EARNINGS_WAIT_DAYS.
    from app.services.scraper import EARNINGS_WAIT_DAYS, _all_earnings_available

    completed = {
        lt.tournament_id: lt.tournament
        for lt in league_tournaments
        if lt.tournament.status == TournamentStatus.COMPLETED.value
    }
    earnings_pending_ids = {
        t.id
        for t in completed.values()
        if (date.today() - t.end_date).days < EARNINGS_WAIT_DAYS
        and not _all_earnings_available(db, str(t.id))
    }
    results_pending_league_ids = {
        lt.league_id for lt in league_tournaments if lt.tournament_id in earnings_pending_ids
    }
    if season_ids:
        results_pending_league_ids |= {
            row.league_id
            for row in db.query(Pick.league_id)
            .join(
                LeagueTournament,
                (LeagueTournament.league_id == Pick.league_id)
                & (LeagueTournament.tournament_id == Pick.tournament_id),
            )
            .filter(
                Pick.season_id.in_(season_ids),
                Pick.tournament_id.in_(completed),
                Pick.points_earned.is_(None),
            )
            .distinct()
        }
    # Playoff rounds are only "completed" once scored and advanced.
    unfinished_config_ids = {
        pr.playoff_config_id for pr in all_playoff_rounds if pr.tournament_id in completed
    }
    results_pending_league_ids |= {
        c.league_id for c in playoff_configs if c.id in unfinished_config_ids
    }

    # 6c. The final's pod, only once that round is completed
    completed_final_ids = [pr.id for pr in final_by_config.values() if pr.status == "completed"]
    final_pod_by_round: dict[int, PlayoffPod] = {}
    if completed_final_ids:
        final_pods = (
            db.query(PlayoffPod)
            .filter(PlayoffPod.playoff_round_id.in_(completed_final_ids))
            .options(joinedload(PlayoffPod.winner), selectinload(PlayoffPod.members))
            .all()
        )
        final_pod_by_round = {pod.playoff_round_id: pod for pod in final_pods}

    # Index by (config_id, tournament_id) for O(1) lookup
    round_by_config_tournament: dict[tuple, PlayoffRound] = {}
    for pr in all_playoff_rounds:
        if pr.tournament_id:
            round_by_config_tournament[(pr.playoff_config_id, pr.tournament_id)] = pr

    # 6d. Batch-load pod memberships for current user across all active rounds
    active_round_ids = [pr.id for pr in all_playoff_rounds]
    all_pod_members: list[PlayoffPodMember] = []
    if active_round_ids:
        all_pod_members = (
            db.query(PlayoffPodMember)
            .join(PlayoffPod, PlayoffPodMember.pod_id == PlayoffPod.id)
            .filter(
                PlayoffPod.playoff_round_id.in_(active_round_ids),
                PlayoffPodMember.user_id == current_user.id,
            )
            .all()
        )
    # Load those pods with their members, and which of the members are still in the league
    pods_by_id: dict[int, PlayoffPod] = {}
    approved_pairs: set[tuple[uuid.UUID, uuid.UUID]] = set()  # (league_id, user_id)
    if all_pod_members:
        pod_ids = [pm.pod_id for pm in all_pod_members]
        pods = (
            db.query(PlayoffPod)
            .filter(PlayoffPod.id.in_(pod_ids))
            .options(selectinload(PlayoffPod.members).joinedload(PlayoffPodMember.user))
            .all()
        )
        pods_by_id = {p.id: p for p in pods}
        approved_pairs = {
            (row.league_id, row.user_id)
            for row in db.query(LeagueMember.league_id, LeagueMember.user_id).filter(
                LeagueMember.league_id.in_(league_ids),
                LeagueMember.user_id.in_({pm.user_id for p in pods for pm in p.members}),
                LeagueMember.status == LeagueMemberStatus.APPROVED.value,
            )
        }

    # Index by round_id for O(1) lookup
    pod_member_by_round: dict[int, PlayoffPodMember] = {}
    for pm in all_pod_members:
        pod_member_by_round[pods_by_id[pm.pod_id].playoff_round_id] = pm

    # 6e. Batch-load playoff picks for current user's pod memberships
    pod_member_ids = [pm.id for pm in all_pod_members]
    all_playoff_picks: list[PlayoffPick] = []
    saved_ranking_member_ids: set[int] = set()
    if pod_member_ids:
        saved_ranking_member_ids = {
            row.pod_member_id
            for row in db.query(PlayoffDraftPreference.pod_member_id)
            .filter(PlayoffDraftPreference.pod_member_id.in_(pod_member_ids))
            .distinct()
        }
        all_playoff_picks = (
            db.query(PlayoffPick)
            .filter(PlayoffPick.pod_member_id.in_(pod_member_ids))
            .options(joinedload(PlayoffPick.golfer))
            .order_by(PlayoffPick.draft_slot)
            .all()
        )
    # Index by (pod_member_id, tournament_id) for O(1) lookup
    picks_by_member_tournament: dict[tuple, list[PlayoffPick]] = {}
    for pp in all_playoff_picks:
        key = (pp.pod_member_id, pp.tournament_id)
        picks_by_member_tournament.setdefault(key, []).append(pp)

    # 7. Build summaries
    # Cache _all_r1_teed_off per tournament_id to avoid duplicate aggregate
    # queries when multiple leagues share the same current tournament.
    tee_off_cache: dict[uuid.UUID, bool] = {}

    results: list[LeagueSummaryOut] = []
    _partner_map_cache: dict[uuid.UUID, dict] = {}  # tournament_id → partner map
    for m in memberships:
        league = leagues_by_id[m.league_id]
        season = season_by_league.get(m.league_id)
        is_manager = m.role == "manager"

        # -- Standings --
        rank = None
        is_tied = False
        total_points = None
        member_count = 0

        if season:
            standings = standings_by_league[m.league_id]
            member_count = len(standings)
            for i, row in enumerate(standings):
                if str(row["user_id"]) == str(current_user.id):
                    # Compute rank (1-based) and detect ties
                    r = i + 1
                    pts = row["total_points"]
                    # Check for ties: same total_points as any neighbor
                    tied = False
                    if i > 0 and standings[i - 1]["total_points"] == pts:
                        tied = True
                        r = i  # look backwards for first with same score
                        while r > 0 and standings[r - 1]["total_points"] == pts:
                            r -= 1
                        r += 1
                    if i < len(standings) - 1 and standings[i + 1]["total_points"] == pts:
                        tied = True
                        # Find the first occurrence
                        r = i + 1
                        while r > 1 and standings[r - 2]["total_points"] == pts:
                            r -= 1

                    rank = r
                    is_tied = tied
                    total_points = int(pts)
                    break

        # -- Current tournament --
        lts = lt_by_league.get(m.league_id, [])
        # Sort by start_date
        lts_sorted = sorted(lts, key=lambda x: x.tournament.start_date)
        current_lt: LeagueTournament | None = None
        for lt in lts_sorted:
            if lt.tournament.status == TournamentStatus.IN_PROGRESS.value:
                current_lt = lt
                break
        if current_lt is None:
            for lt in lts_sorted:
                if lt.tournament.status == TournamentStatus.SCHEDULED.value:
                    current_lt = lt
                    break

        current_tournament_out: LeagueSummaryTournament | None = None
        my_pick_out: LeagueSummaryPick | None = None
        pick_window_open = False
        preceding_tournament_name: str | None = None

        if current_lt is not None:
            t = current_lt.tournament
            effective_multiplier = (
                current_lt.multiplier if current_lt.multiplier is not None else 1.0
            )
            check_tee_times = t.status in (
                TournamentStatus.IN_PROGRESS.value,
                TournamentStatus.SCHEDULED.value,
            )
            if check_tee_times:
                if t.id not in tee_off_cache:
                    tee_off_cache[t.id] = _all_r1_teed_off(db, t.id)
                r1_teed_off = tee_off_cache[t.id]
            else:
                r1_teed_off = False

            current_tournament_out = LeagueSummaryTournament(
                id=t.id,
                name=t.name,
                start_date=str(t.start_date),
                end_date=str(t.end_date),
                status=t.status,
                purse_usd=t.purse_usd,
                effective_multiplier=effective_multiplier,
                all_r1_teed_off=r1_teed_off,
            )

            # Pick for current tournament
            pick = picks_by_lt.get((m.league_id, t.id))
            if pick is not None:
                my_pick_out = LeagueSummaryPick(
                    golfer_name=pick.golfer.name,
                    golfer_pga_tour_id=pick.golfer.pga_tour_id,
                    is_locked=pick.is_locked,
                )

            # Pick window open.
            # A concurrent in-progress event (same start_date) must not block picks —
            # only a prior-week in-progress tournament should.
            has_blocking_in_progress = any(g.start_date < t.start_date for g in global_in_progress)
            pick_window_open = t.status == TournamentStatus.IN_PROGRESS.value or (
                not has_blocking_in_progress and t.start_date == globally_next_start_date
            )

            # Preceding tournament name (for "Picks open after X" message)
            if not pick_window_open and t.status == TournamentStatus.SCHEDULED.value:
                # Find the global tournament immediately before this one that's not completed
                preceding = None
                for gt in all_global_non_completed:
                    if (
                        gt.start_date < t.start_date
                        and gt.status != TournamentStatus.COMPLETED.value
                    ):
                        preceding = gt  # keep last one before current
                if preceding is None:
                    earlier_in_progress = [
                        g for g in global_in_progress if g.start_date < t.start_date
                    ]
                    if earlier_in_progress:
                        preceding = earlier_in_progress[0]
                if preceding is not None:
                    preceding_tournament_name = preceding.name

        # -- Playoff context --
        is_playoff_week = False
        is_in_playoffs = False
        my_playoff_picks_out: list[LeagueSummaryPlayoffPick] = []
        playoff_scoring_pending = False
        scoring_pending_tournament_name: str | None = None
        playoff_round_name: str | None = None
        playoff_opponents: list[str] = []
        playoff_rankings_saved = False
        playoff_champion_name: str | None = None
        playoff_result: str | None = None

        config = config_by_league.get(m.league_id)
        final_round = final_by_config.get(config.id) if config else None
        final_pod = final_pod_by_round.get(final_round.id) if final_round else None
        if final_pod and final_pod.winner:
            playoff_champion_name = final_pod.winner.display_name
            if final_pod.winner_user_id == current_user.id:
                playoff_result = "champion"
            elif any(pm.user_id == current_user.id for pm in final_pod.members):
                playoff_result = "runner_up"

        if config and config.playoff_size > 0 and current_lt is not None:
            t = current_lt.tournament
            # Look up from batch-loaded data (no per-league DB queries)
            active_round = round_by_config_tournament.get((config.id, t.id))
            if active_round:
                is_playoff_week = True
                rounds_left = final_round.round_number - active_round.round_number
                playoff_round_name = {0: "Final", 1: "Semifinal", 2: "Quarterfinal"}.get(
                    rounds_left, f"Round {active_round.round_number}"
                )
                pod_member = pod_member_by_round.get(active_round.id)
                if pod_member:
                    is_in_playoffs = True
                    playoff_rankings_saved = pod_member.id in saved_ranking_member_ids
                    pod = pods_by_id[pod_member.pod_id]
                    # Leave out departed members' bye slots. An eliminated slot in a pod
                    # with no winner is a bye even if that member has since rejoined;
                    # with a winner set (manager override) it is just the loser.
                    playoff_opponents = [
                        pm.user.display_name
                        for pm in sorted(pod.members, key=lambda pm: pm.seed)
                        if pm.user_id != current_user.id
                        and (league.id, pm.user_id) in approved_pairs
                        and not (pm.is_eliminated and pod.winner_user_id is None)
                    ]
                    playoff_picks = picks_by_member_tournament.get((pod_member.id, t.id), [])
                    # For team events, include partner name. Cache partner map
                    # per tournament to avoid re-querying for each league.
                    pmap = None
                    if t.is_team_event and t.id not in _partner_map_cache:
                        from app.services.playoff import _build_partner_map

                        _partner_map_cache[t.id] = _build_partner_map(db, t.id)
                    if t.is_team_event:
                        pmap = _partner_map_cache.get(t.id)
                    my_playoff_picks_out = []
                    for pp in playoff_picks:
                        partner = pmap.get(pp.golfer_id) if pmap else None
                        my_playoff_picks_out.append(
                            LeagueSummaryPlayoffPick(
                                golfer_name=pp.golfer.name,
                                golfer_pga_tour_id=pp.golfer.pga_tour_id,
                                partner_name=partner.golfer.name if partner else None,
                            )
                        )
            elif config.status == "pending" and season:
                # Bracket not seeded yet — check if scoring is pending.
                unscored = (
                    db.query(Pick)
                    .join(Tournament, Pick.tournament_id == Tournament.id)
                    .join(
                        LeagueTournament,
                        (LeagueTournament.league_id == Pick.league_id)
                        & (LeagueTournament.tournament_id == Pick.tournament_id),
                    )
                    .filter(
                        Pick.league_id == league.id,
                        Pick.season_id == season.id,
                        Tournament.status == "completed",
                        Pick.points_earned.is_(None),
                    )
                    .first()
                )
                if unscored:
                    playoff_scoring_pending = True
                    scoring_pending_tournament_name = (
                        db.query(Tournament.name).filter_by(id=unscored.tournament_id).scalar()
                    )

        results.append(
            LeagueSummaryOut(
                league_id=league.id,
                league_name=league.name,
                rank=rank,
                is_tied=is_tied,
                total_points=total_points,
                member_count=member_count,
                no_pick_penalty=league.no_pick_penalty,
                is_manager=is_manager,
                current_tournament=current_tournament_out,
                my_pick=my_pick_out,
                results_pending=league.id in results_pending_league_ids,
                has_playoffs=bool(config and config.is_enabled and config.playoff_size > 0),
                is_playoff_week=is_playoff_week,
                is_in_playoffs=is_in_playoffs,
                my_playoff_picks=my_playoff_picks_out,
                playoff_round_name=playoff_round_name,
                playoff_opponents=playoff_opponents,
                playoff_rankings_saved=playoff_rankings_saved,
                playoff_champion_name=playoff_champion_name,
                playoff_result=playoff_result,
                pick_window_open=pick_window_open,
                preceding_tournament_name=preceding_tournament_name,
                playoff_scoring_pending=playoff_scoring_pending,
                scoring_pending_tournament_name=scoring_pending_tournament_name,
            )
        )

    return results
