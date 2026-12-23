"""
Picks router — /leagues/{league_id}/picks/*

Endpoints:
  POST  /leagues/{league_id}/picks                          Submit a pick for the active season
  GET   /leagues/{league_id}/picks/mine                     My picks for the active season
  GET   /leagues/{league_id}/picks                          All picks (completed tournaments only)
  GET   /leagues/{league_id}/picks/tournament/{t_id}        Pick breakdown for one tournament
  PATCH /leagues/{league_id}/picks/{pick_id}                Change the golfer on an existing pick
  PUT   /leagues/{league_id}/picks/admin-override  Manager: upsert or delete any member's pick
"""

import logging
import uuid
from collections import defaultdict
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import and_, or_
from sqlalchemy import func as sqlfunc
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import (
    get_active_season,
    get_current_user,
    get_viewed_season,
    require_active_purchase,
    require_league_manager,
    require_league_member,
    require_open_season,
    require_season_viewer,
)
from app.limiter import limiter
from app.models import (
    Golfer,
    League,
    LeagueMember,
    LeagueMemberStatus,
    LeaguePurchase,
    LeagueTournament,
    Pick,
    PlayoffConfig,
    PlayoffRound,
    Season,
    Tournament,
    TournamentEntry,
    TournamentStatus,
    User,
)
from app.schemas.pick import PickCreate, PickOut, PickUpdate
from app.services.picks import all_r1_teed_off as _all_r1_teed_off
from app.services.picks import validate_new_pick, validate_pick_change
from app.services.scoring import invalidate_standings_cache
from app.services.seasons import in_season, season_members

# ---------------------------------------------------------------------------
# Response schemas for the tournament picks summary endpoint
# ---------------------------------------------------------------------------


class PickerInfo(BaseModel):
    user_id: str
    display_name: str
    points_earned: float | None


class GolferPickGroup(BaseModel):
    golfer_id: str
    golfer_name: str
    pick_count: int
    pickers: list[PickerInfo]
    earnings_usd: float | None  # raw golfer earnings before multiplier
    missed_cut: bool  # True when entry.status == "CUT"


class NoPicker(BaseModel):
    user_id: str
    display_name: str


class WinnerInfo(BaseModel):
    golfer_name: str
    pick_count: int  # 0 if no league member picked the winner


class TournamentPicksSummary(BaseModel):
    tournament_status: str
    member_count: int
    picks_by_golfer: list[GolferPickGroup]  # sorted by pick_count desc
    no_pick_members: list[NoPicker]
    winner: WinnerInfo | None  # None for non-completed tournaments


class UsedGolferInfo(BaseModel):
    golfer_id: str
    golfer_name: str
    tournament_name: str


class MemberPickContext(BaseModel):
    """Lightweight context for the revise-pick form: existing pick + used golfers."""

    existing_golfer_id: str | None  # current pick for this tournament, or None
    used_golfers: list[UsedGolferInfo]  # golfers this member already used this season


log = logging.getLogger(__name__)

router = APIRouter(prefix="/leagues/{league_id}/picks", tags=["picks"])


def _picks_with_relations(query):
    """Eagerly load golfer, tournament, and entry so they're available for the schema."""
    return query.options(
        joinedload(Pick.golfer),
        joinedload(Pick.tournament),
        joinedload(Pick.entry),
    )


@router.post("", response_model=PickOut, status_code=201)
@limiter.limit("30/hour")
def submit_pick(
    request: Request,
    body: PickCreate,
    league_and_member: tuple[League, LeagueMember] = Depends(require_league_member),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    season: Season = Depends(get_active_season),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Submit a pick for an upcoming tournament.

    Validates:
    - Tournament is SCHEDULED and start_date is in the future
    - Golfer is in the tournament field
    - User hasn't picked this golfer this season (no-repeat rule)
    - User doesn't already have a pick for this tournament
    """
    league, _ = league_and_member

    validate_new_pick(
        db,
        league_id=league.id,
        season=season,
        user_id=current_user.id,
        tournament_id=body.tournament_id,
        golfer_id=body.golfer_id,
    )

    pick = Pick(
        league_id=league.id,
        season_id=season.id,
        user_id=current_user.id,
        tournament_id=body.tournament_id,
        golfer_id=body.golfer_id,
    )
    db.add(pick)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        log.warning(
            "Duplicate pick submission: user=%s league=%s tournament=%s",
            str(current_user.id),
            str(league.id),
            str(body.tournament_id),
        )
        raise HTTPException(
            status_code=409,
            detail="A pick for this tournament already exists. Refresh and try again.",
        )

    invalidate_standings_cache(db, season)
    db.commit()
    log.info(
        "Pick submitted: user=%s league=%s tournament=%s golfer=%s",
        str(current_user.id),
        str(league.id),
        str(body.tournament_id),
        str(body.golfer_id),
    )
    return _picks_with_relations(db.query(Pick)).filter_by(id=pick.id).first()


@router.get("/member-context", response_model=MemberPickContext)
def get_member_pick_context(
    user_id: uuid.UUID,
    tournament_id: uuid.UUID,
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    season: Season = Depends(get_active_season),
    db: Session = Depends(get_db),
):
    """
    Lightweight context for the revise-pick form.

    Returns the member's existing pick for this tournament (if any) and
    all golfers they've already used this season — enough for the frontend
    to pre-fill the dropdown and show no-repeat warnings without loading
    every pick in the league.
    """
    league, _ = league_and_manager

    # Existing pick for this tournament
    existing = (
        db.query(Pick)
        .filter_by(
            league_id=league.id,
            season_id=season.id,
            user_id=user_id,
            tournament_id=tournament_id,
        )
        .first()
    )

    # All golfers this member has used this season (excluding the current tournament)
    used = (
        db.query(Pick.golfer_id, Golfer.name, Tournament.name.label("tournament_name"))
        .join(Pick.golfer)
        .join(Pick.tournament)
        .filter(
            Pick.league_id == league.id,
            Pick.season_id == season.id,
            Pick.user_id == user_id,
            Pick.tournament_id != tournament_id,
        )
        .all()
    )

    return MemberPickContext(
        existing_golfer_id=str(existing.golfer_id) if existing else None,
        used_golfers=[
            UsedGolferInfo(
                golfer_id=str(row.golfer_id),
                golfer_name=row.name,
                tournament_name=row.tournament_name,
            )
            for row in used
        ],
    )


@router.get("/mine", response_model=list[PickOut])
def get_my_picks(
    league_and_member: tuple[League, LeagueMember | None] = Depends(require_season_viewer),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    season: Season = Depends(get_viewed_season),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return the current user's picks for the active season, scoped to the league's schedule."""
    league, _ = league_and_member
    scheduled_tournament_ids = (
        db.query(LeagueTournament.tournament_id).filter_by(league_id=league.id).scalar_subquery()
    )
    return _picks_with_relations(
        db.query(Pick).filter(
            Pick.league_id == league.id,
            Pick.season_id == season.id,
            Pick.user_id == current_user.id,
            Pick.tournament_id.in_(scheduled_tournament_ids),
        )
    ).all()


@router.get("", response_model=list[PickOut])
def get_all_picks(
    league_and_member: tuple[League, LeagueMember | None] = Depends(require_season_viewer),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    season: Season = Depends(get_viewed_season),
    db: Session = Depends(get_db),
    user_id: uuid.UUID | None = None,
):
    """
    Return all picks for the active season that are safe to reveal.

    A tournament's picks are revealed when:
      - The tournament is COMPLETED, OR
      - The tournament is IN_PROGRESS AND all Round 1 tee times have passed
        (i.e. every golfer in the field has teed off and no one can copy picks).

    Picks for SCHEDULED tournaments are always withheld.

    Optional query parameter ``user_id`` filters to a single member's picks.
    When omitted, all members' picks are returned (backwards compatible).
    """
    league, _ = league_and_member
    scheduled_tournament_ids = (
        db.query(LeagueTournament.tournament_id).filter_by(league_id=league.id).scalar_subquery()
    )
    now_utc = datetime.now(tz=UTC)

    # Subquery: tournament IDs where the last tee time has already passed.
    # Uses TournamentEntry.tee_time — the same source as pick locking — for consistency.
    all_teed_off_sq = (
        db.query(TournamentEntry.tournament_id)
        .filter(
            TournamentEntry.tee_time.isnot(None),
        )
        .group_by(TournamentEntry.tournament_id)
        .having(sqlfunc.max(TournamentEntry.tee_time) <= now_utc)
        .scalar_subquery()
    )

    base_query = db.query(Pick).filter_by(league_id=league.id, season_id=season.id)
    if user_id is not None:
        base_query = base_query.filter(Pick.user_id == user_id)

    return _picks_with_relations(
        base_query.join(Pick.tournament).filter(
            Tournament.id.in_(scheduled_tournament_ids),
            or_(
                Tournament.status == TournamentStatus.COMPLETED.value,
                and_(
                    Tournament.status == TournamentStatus.IN_PROGRESS.value,
                    Tournament.id.in_(all_teed_off_sq),
                ),
            ),
        )
    ).all()


@router.get("/tournament/{tournament_id}", response_model=TournamentPicksSummary)
def get_tournament_picks_summary(
    tournament_id: uuid.UUID,
    league_and_member: tuple[League, LeagueMember | None] = Depends(require_season_viewer),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    db: Session = Depends(get_db),
):
    """
    Return pick breakdown for a specific tournament.

    Picks are hidden while status=scheduled to prevent copying before the
    tournament begins. Once in_progress, picks are revealed only after all
    Round 1 tee times have passed (everyone has teed off). Always visible
    once completed.
    """
    league, _ = league_and_member

    lt = (
        db.query(LeagueTournament)
        .filter_by(league_id=league.id, tournament_id=tournament_id)
        .first()
    )
    if not lt:
        raise HTTPException(404, "Tournament not in this league's schedule")

    tournament = lt.tournament
    if tournament.status == TournamentStatus.SCHEDULED.value:
        raise HTTPException(403, "Picks are revealed once the tournament begins")
    if tournament.status == TournamentStatus.IN_PROGRESS.value and not _all_r1_teed_off(
        db, tournament.id
    ):
        raise HTTPException(403, "Picks are revealed once all golfers have teed off")

    season = (
        db.query(Season).filter_by(league_id=league.id, year=tournament.start_date.year).first()
    )
    members = season_members(db, season) if season else []

    picks = (
        db.query(Pick)
        .filter_by(league_id=league.id, tournament_id=tournament_id)
        .options(joinedload(Pick.golfer), joinedload(Pick.user), joinedload(Pick.entry))
        .all()
    )

    golfer_map: dict[str, dict] = defaultdict(
        lambda: {
            "golfer_id": None,
            "golfer_name": None,
            "pickers": [],
            "earnings_usd": None,
            "missed_cut": False,
        }
    )
    picker_ids: set[uuid.UUID] = set()

    for pick in picks:
        gid = str(pick.golfer_id)
        golfer_map[gid]["golfer_id"] = gid
        golfer_map[gid]["golfer_name"] = pick.golfer.name
        golfer_map[gid]["earnings_usd"] = pick.earnings_usd  # same for all pickers of this golfer
        golfer_map[gid]["missed_cut"] = pick.entry is not None and pick.entry.status == "CUT"
        golfer_map[gid]["pickers"].append(
            PickerInfo(
                user_id=str(pick.user_id),
                display_name=pick.user.display_name,
                points_earned=pick.points_earned,
            )
        )
        picker_ids.add(pick.user_id)

    picks_by_golfer = sorted(
        [
            GolferPickGroup(
                golfer_id=v["golfer_id"],
                golfer_name=v["golfer_name"],
                pick_count=len(v["pickers"]),
                pickers=v["pickers"],
                earnings_usd=v["earnings_usd"],
                missed_cut=v["missed_cut"],
            )
            for v in golfer_map.values()
        ],
        key=lambda g: -g.pick_count,
    )

    no_pick_members = [
        NoPicker(user_id=str(m.user_id), display_name=m.user.display_name)
        for m in members
        if m.user_id not in picker_ids
    ]

    # For completed tournaments, find the actual winner (finish_position=1)
    winner: WinnerInfo | None = None
    if tournament.status == TournamentStatus.COMPLETED.value:
        top_entry = (
            db.query(TournamentEntry)
            .filter_by(tournament_id=tournament_id, finish_position=1)
            .options(joinedload(TournamentEntry.golfer))
            .first()
        )
        if top_entry:
            pick_count = sum(1 for g in picks_by_golfer if g.golfer_id == str(top_entry.golfer_id))
            winner = WinnerInfo(
                golfer_name=top_entry.golfer.name,
                pick_count=pick_count,
            )

    return TournamentPicksSummary(
        tournament_status=tournament.status,
        member_count=len(members),
        picks_by_golfer=picks_by_golfer,
        no_pick_members=no_pick_members,
        winner=winner,
    )


@router.patch("/{pick_id}", response_model=PickOut)
@limiter.limit("30/hour")
def change_pick(
    request: Request,
    pick_id: uuid.UUID,
    body: PickUpdate,
    league_and_member: tuple[League, LeagueMember] = Depends(require_league_member),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    season: Season = Depends(get_active_season),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Change the golfer on an existing pick.

    The pick must belong to the current user. Lock rules:
    - SCHEDULED: allowed until tournament.start_date
    - IN_PROGRESS: allowed until the new golfer's tee_time passes
    - COMPLETED: never allowed
    """
    league, _ = league_and_member

    # Lock the row first (plain query — FOR UPDATE is incompatible with outer joins).
    # Then load relations via the identity map (SQLAlchemy caches the locked row).
    locked = (
        db.query(Pick)
        .filter_by(id=pick_id, league_id=league.id, user_id=current_user.id)
        .with_for_update()
        .first()
    )
    if not locked:
        pick = None
    else:
        pick = _picks_with_relations(db.query(Pick)).filter_by(id=pick_id).first()
    if not pick:
        log.warning(
            "Pick not found for change: pick_id=%s user=%s league=%s",
            str(pick_id),
            str(current_user.id),
            str(league.id),
        )
        raise HTTPException(status_code=404, detail="Pick not found")

    validate_pick_change(
        db,
        pick=pick,
        new_golfer_id=body.golfer_id,
        season=season,
        league_id=league.id,
        user_id=current_user.id,
    )

    pick.golfer_id = body.golfer_id
    invalidate_standings_cache(db, season)
    db.commit()

    log.info("Pick changed: pick=%s new_golfer=%s", str(pick_id), str(body.golfer_id))
    return _picks_with_relations(db.query(Pick)).filter_by(id=pick.id).first()


class AdminPickOverride(BaseModel):
    user_id: uuid.UUID
    tournament_id: uuid.UUID
    golfer_id: uuid.UUID | None  # None = remove the pick


@router.put("/admin-override", response_model=PickOut | None)
def admin_override_pick(
    body: AdminPickOverride,
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    season: Season = Depends(require_open_season),
    db: Session = Depends(get_db),
):
    """
    Manager-only: create, replace, or delete any league member's pick.

    - golfer_id provided → upsert the pick (create or replace existing)
    - golfer_id null     → delete the pick if it exists

    Bypassed rules: pick deadline, field eligibility (golfer does not need a
    TournamentEntry record — the field may not be released yet).

    Still enforced: the no-repeat rule. A manager cannot assign a golfer the
    member has already used in a different regular season tournament this season.
    """
    league, _ = league_and_manager

    # Verify the tournament is in this league's schedule
    lt = (
        db.query(LeagueTournament)
        .filter_by(league_id=league.id, tournament_id=body.tournament_id)
        .first()
    )
    if not lt:
        log.warning(
            "Admin override: tournament not in schedule: league=%s tournament=%s",
            str(league.id),
            str(body.tournament_id),
        )
        raise HTTPException(status_code=422, detail="Tournament is not in this league's schedule")

    # Block admin override for playoff-designated tournaments — those picks live in
    # PlayoffPick rows and are managed through the playoff bracket endpoints.
    is_playoff_tournament = (
        db.query(PlayoffRound)
        .join(PlayoffConfig, PlayoffRound.playoff_config_id == PlayoffConfig.id)
        .filter(
            PlayoffConfig.league_id == league.id,
            PlayoffConfig.season_id == season.id,
            PlayoffRound.tournament_id == body.tournament_id,
        )
        .first()
    ) is not None
    if is_playoff_tournament:
        raise HTTPException(
            status_code=422,
            detail=(
                "This is a playoff tournament — manage picks through the playoff bracket endpoints"
            ),
        )

    # Block once the regular season is over. The regular season is considered locked
    # when the last non-playoff tournament in the league's schedule has completed.
    playoff_tournament_ids: set = set()
    config = db.query(PlayoffConfig).filter_by(league_id=league.id, season_id=season.id).first()
    if config:
        playoff_tournament_ids = {
            row.tournament_id
            for row in db.query(PlayoffRound.tournament_id)
            .filter(
                PlayoffRound.playoff_config_id == config.id,
                PlayoffRound.tournament_id.isnot(None),
            )
            .all()
        }
    last_regular_season = (
        db.query(Tournament)
        .join(LeagueTournament, LeagueTournament.tournament_id == Tournament.id)
        .filter(
            LeagueTournament.league_id == league.id,
            in_season(season),
            Tournament.id.notin_(playoff_tournament_ids) if playoff_tournament_ids else True,
        )
        .order_by(Tournament.start_date.desc())
        .first()
    )
    if last_regular_season and last_regular_season.status == TournamentStatus.COMPLETED.value:
        raise HTTPException(
            status_code=422,
            detail="The regular season has ended — pick records are permanently locked",
        )

    # Verify the target user is an approved member of this league
    membership = (
        db.query(LeagueMember)
        .filter_by(
            league_id=league.id,
            user_id=body.user_id,
            status=LeagueMemberStatus.APPROVED.value,
        )
        .first()
    )
    if not membership:
        log.warning(
            "Admin override: user not approved member: league=%s user=%s",
            str(league.id),
            str(body.user_id),
        )
        raise HTTPException(status_code=404, detail="User is not an approved league member")

    # Find existing pick for this user + tournament in the active season
    existing = (
        db.query(Pick)
        .filter_by(
            league_id=league.id,
            season_id=season.id,
            user_id=body.user_id,
            tournament_id=body.tournament_id,
        )
        .first()
    )

    if body.golfer_id is None:
        # Remove pick
        if existing:
            db.delete(existing)
            db.commit()
        return None

    # Verify the golfer exists in the database (field eligibility is intentionally bypassed —
    # the manager can override before the official field is released).
    golfer = db.query(Golfer).filter_by(id=body.golfer_id).first()
    if not golfer:
        log.warning(
            "Admin override: golfer not found: league=%s golfer=%s",
            str(league.id),
            str(body.golfer_id),
        )
        raise HTTPException(status_code=404, detail="Golfer not found")

    # No-repeat rule is enforced for admin overrides. A manager cannot assign a golfer
    # the member has already used in a different tournament this season.
    no_repeat_conflict = (
        db.query(Pick)
        .filter(
            Pick.league_id == league.id,
            Pick.season_id == season.id,
            Pick.user_id == body.user_id,
            Pick.golfer_id == body.golfer_id,
            Pick.tournament_id != body.tournament_id,  # exclude the tournament being overridden
        )
        .first()
    )
    if no_repeat_conflict:
        raise HTTPException(
            status_code=422,
            detail=(
                f"{golfer.name} has already been used by this member "
                "in another tournament this season"
            ),
        )

    tournament = db.query(Tournament).filter_by(id=body.tournament_id).first()

    if existing:
        existing.golfer_id = body.golfer_id
        existing.points_earned = None  # reset so rescore recalculates
        db.flush()
        pick_id = existing.id
    else:
        pick = Pick(
            league_id=league.id,
            season_id=season.id,
            user_id=body.user_id,
            tournament_id=body.tournament_id,
            golfer_id=body.golfer_id,
        )
        db.add(pick)
        db.flush()
        pick_id = pick.id

    log.info(
        "Admin pick override: league=%s user=%s tournament=%s golfer=%s",
        str(league.id),
        str(body.user_id),
        str(body.tournament_id),
        str(body.golfer_id),
    )

    # If the tournament is already completed, rescore this league's picks immediately
    # so points_earned is populated without waiting for the next scheduled sync.
    # Uses rescore_league_picks (pure SQL, no ESPN calls).
    if tournament and tournament.status == TournamentStatus.COMPLETED.value:
        from app.services.scoring import rescore_league_picks

        rescore_league_picks(db, tournament.id, league.id)
        db.commit()
    else:
        invalidate_standings_cache(db, season)
        db.commit()

    return _picks_with_relations(db.query(Pick)).filter_by(id=pick_id).first()
