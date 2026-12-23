"""
Leagues router — /leagues/*

Endpoints:
  POST   /leagues                                     Create a new league
  POST   /leagues/join/{invite_code}                  Submit a join request via invite link
  GET    /leagues/{league_id}                         Get league details (members only)
  PATCH  /leagues/{league_id}                         Update league name/penalty (manager only)
  DELETE /leagues/{league_id}                         Delete a league and all its data (manager)
  GET    /leagues/{league_id}/members                 List approved members
  PATCH  /leagues/{league_id}/members/{user_id}/role  Change a member's role (manager only)
  DELETE /leagues/{league_id}/members/me              Leave a league (any approved member)
  DELETE /leagues/{league_id}/members/{user_id}       Remove a member (manager only)
  GET    /leagues/{league_id}/requests                List pending join requests (manager only)
  POST   /leagues/{league_id}/requests/{user_id}/approve  Approve a join request (manager only)
  DELETE /leagues/{league_id}/requests/{user_id}      Deny/delete a join request (manager only)
  GET    /leagues/{league_id}/tournaments             List league's selected tournaments
  PUT    /leagues/{league_id}/tournaments             Replace league's tournament schedule (manager)
"""

import datetime
import logging
import math
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, field_validator
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.config import settings
from app.database import get_db
from app.dependencies import (
    get_active_season,
    get_current_user,
    get_league_or_404,
    get_viewed_season,
    require_active_purchase,
    require_league_manager,
    require_league_member,
    require_open_season,
    require_season_viewer,
)
from app.limiter import limiter
from app.models import (
    League,
    LeagueEmail,
    LeagueMember,
    LeagueMemberRole,
    LeagueMemberStatus,
    LeaguePurchase,
    LeaguePurchaseEvent,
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
    User,
)
from app.models.deleted_league import DeletedLeague
from app.models.tournament import TournamentStatus
from app.schemas.league import (
    LeagueCreate,
    LeagueEmailOut,
    LeagueJoinPreview,
    LeagueMemberOut,
    LeagueOut,
    LeagueRequestOut,
    LeagueUpdate,
    RenewalOut,
    RoleUpdate,
    RosterMemberOut,
    SendLeagueEmailRequest,
)
from app.schemas.tournament import LeagueTournamentOut
from app.services.picks import all_r1_teed_off as _all_r1_teed_off
from app.services.scoring import invalidate_standings_cache_for_league
from app.services.seasons import (
    active_season,
    active_year,
    close_if_over,
    in_season,
    next_season_year,
    require_another_manager,
    season_members,
    season_on_sale,
    start_season,
)

log = logging.getLogger(__name__)

LEAGUE_MEMBER_CAP = 500
LEAGUE_PENDING_CAP = LEAGUE_MEMBER_CAP // 5  # 100
USER_LEAGUE_CAP = 5  # Max approved leagues a single user may belong to (created + joined combined)

router = APIRouter(prefix="/leagues", tags=["leagues"])

# ---------------------------------------------------------------------------
# League creation
# ---------------------------------------------------------------------------


def _current_memberships(db: Session, user_id: uuid.UUID):
    """The user's memberships and requests, without leagues whose last season has finished."""
    return (
        db.query(LeagueMember)
        .outerjoin(
            Season, (Season.league_id == LeagueMember.league_id) & Season.is_active.is_(True)
        )
        .filter(
            LeagueMember.user_id == user_id,
            Season.year.is_(None)
            | (Season.year >= (season_on_sale(db) or datetime.date.today().year)),
        )
    )


def check_league_cap(db: Session, user: User, action: str) -> None:
    """Refuse a user who is in too many leagues already. Pending requests count."""
    count = _current_memberships(db, user.id).count()
    if count >= USER_LEAGUE_CAP:
        raise HTTPException(
            status_code=400,
            detail=(
                f"You have reached the maximum of {USER_LEAGUE_CAP} leagues. "
                f"Leave a league or withdraw a pending request before {action} another."
            ),
        )


@router.post("", response_model=LeagueOut, status_code=201)
@limiter.limit("5/hour")
def create_league(
    request: Request,
    body: LeagueCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Create a new league. The creator is automatically made an approved admin.
    Its first season is the one that still has tournaments to play. All leagues are
    private by default — joining requires an invite link and manager approval.
    """
    # Guard: league creation may be restricted to platform admins only.
    if settings.LEAGUE_CREATION_RESTRICTED and not current_user.is_platform_admin:
        raise HTTPException(
            status_code=403,
            detail="League creation is not available yet. Stay tuned!",
        )

    # Guard: per-user league cap — count approved + pending so pending requests count
    # toward the cap. Checked before any DB write so nothing is rolled back.
    check_league_cap(db, current_user, "creating")

    is_admin = current_user.is_platform_admin
    league = League(
        name=body.name,
        no_pick_penalty=body.no_pick_penalty,
        auto_accept_requests=body.auto_accept_requests,
        created_by=current_user.id,
        is_admin_league=is_admin,
        has_active_purchase=is_admin,  # admin leagues are always active
        # is_public defaults to False; invite_code auto-generated by model default
    )
    db.add(league)
    db.flush()  # Get the league ID before adding related objects.

    # Auto-add creator as an approved league manager — no approval step needed for the founder.
    membership = LeagueMember(
        league_id=league.id,
        user_id=current_user.id,
        role=LeagueMemberRole.MANAGER.value,
        status=LeagueMemberStatus.APPROVED.value,
    )
    db.add(membership)

    # Create the initial season: this year's, or next year's once this year's is over.
    season_year = season_on_sale(db) or datetime.date.today().year
    season = Season(league_id=league.id, year=season_year, is_active=True)
    db.add(season)

    db.commit()
    db.refresh(league)

    # Platform admin leagues are permanently exempt from payment gating.
    # Insert an Elite purchase row so the member-limit check in approve_join_request
    # works consistently without special-casing the admin bypass everywhere.
    if current_user.is_platform_admin:
        now = datetime.datetime.now(datetime.UTC)
        db.add(
            LeaguePurchase(
                league_id=league.id,
                season_year=season_year,
                tier="elite",
                member_limit=500,
                amount_cents=0,
                paid_at=now,
            )
        )
        db.add(
            LeaguePurchaseEvent(
                league_id=league.id,
                season_year=season_year,
                tier="elite",
                member_limit=500,
                amount_cents=0,
                event_type="initial",
                paid_at=now,
            )
        )
        db.commit()

    return league


# ---------------------------------------------------------------------------
# Invite-code join
# ---------------------------------------------------------------------------


def _finished_season_year(db: Session, league: League) -> int | None:
    season = active_season(db, league.id)
    return season.year if season and close_if_over(db, league, season) else None


@router.get("/join/{invite_code}", response_model=LeagueJoinPreview)
def preview_join(
    invite_code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Preview a league before submitting a join request.

    Returns the league name, member count, and the current user's
    relationship to it (None = no request, "pending" = waiting, "approved" = member).
    Does not create or modify any records.
    """
    league = db.query(League).filter_by(invite_code=invite_code).first()
    if not league:
        raise HTTPException(status_code=404, detail="Invalid invite link — league not found")

    member_count = (
        db.query(LeagueMember)
        .filter_by(league_id=league.id, status=LeagueMemberStatus.APPROVED.value)
        .count()
    )

    existing = (
        db.query(LeagueMember).filter_by(league_id=league.id, user_id=current_user.id).first()
    )

    return LeagueJoinPreview(
        league_id=league.id,
        name=league.name,
        member_count=member_count,
        user_status=existing.status if existing else None,
        accepting_requests=league.accepting_requests,
        auto_accept_requests=league.auto_accept_requests,
        finished_season=_finished_season_year(db, league),
    )


@router.get("/my-requests", response_model=list[LeagueRequestOut])
def my_join_requests(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return the current user's pending join requests across all leagues."""
    rows = (
        db.query(LeagueMember, League)
        .join(League, LeagueMember.league_id == League.id)
        .filter(
            LeagueMember.user_id == current_user.id,
            LeagueMember.status == LeagueMemberStatus.PENDING.value,
        )
        .all()
    )
    return [
        LeagueRequestOut(
            league_id=league.id,
            league_name=league.name,
            requested_at=member.joined_at,
        )
        for member, league in rows
    ]


@router.post("/join/{invite_code}", response_model=LeagueMemberOut, status_code=201)
@limiter.limit("10/hour")
def request_to_join(
    request: Request,
    invite_code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Submit a join request using a league's invite code.

    Private leagues (default): creates a "pending" membership. A league manager must
    approve before the user has access to the league.

    Public leagues (future): auto-approves and returns an "approved" membership.

    The invite code is shared by league managers; it is the only way to request
    membership. Admins can find their invite link in the Admin panel.

    Rate-limited to 10 requests per IP per hour to prevent invite-code brute-forcing.
    Max 50 pending requests per league. Max 500 approved members per league.
    """
    league = db.query(League).filter_by(invite_code=invite_code).first()
    if not league:
        raise HTTPException(status_code=404, detail="Invalid invite link — league not found")

    existing = (
        db.query(LeagueMember).filter_by(league_id=league.id, user_id=current_user.id).first()
    )
    if existing:
        if existing.status == LeagueMemberStatus.APPROVED.value:
            raise HTTPException(status_code=409, detail="You are already a member of this league")
        raise HTTPException(
            status_code=409,
            detail="You already have a pending join request for this league",
        )

    # Guard: league not accepting new requests (existing pending/approved members unaffected).
    if not league.accepting_requests:
        raise HTTPException(
            status_code=403,
            detail="This league is not currently accepting new join requests.",
        )

    finished = _finished_season_year(db, league)
    if finished:
        raise HTTPException(
            status_code=403,
            detail=f"The {finished} season is over. You can join once the next one starts.",
        )

    # Lock the league row to serialize concurrent join requests. This prevents
    # TOCTOU races on the member limit, pending cap, and user league cap checks.
    db.query(League).filter_by(id=league.id).with_for_update().first()

    # Guard: per-user league cap — count both approved memberships and pending requests
    # so a user can't submit unlimited requests that would exceed the cap if all approved.
    check_league_cap(db, current_user, "joining")

    # Guard: too many pending requests already in the queue for this league.
    pending_count = (
        db.query(LeagueMember)
        .filter_by(league_id=league.id, status=LeagueMemberStatus.PENDING.value)
        .count()
    )
    if pending_count >= LEAGUE_PENDING_CAP:
        raise HTTPException(
            status_code=400,
            detail=(
                "This league has too many pending join requests. "
                "Please try again later or contact the league manager."
            ),
        )

    # Auto-accept or public leagues skip the approval step — check member cap first.
    should_auto_approve = league.is_public or league.auto_accept_requests
    if should_auto_approve:
        approved_count = (
            db.query(LeagueMember)
            .filter_by(league_id=league.id, status=LeagueMemberStatus.APPROVED.value)
            .count()
        )
        # Determine the member limit from the league purchase.
        from app.models.league_purchase import LeaguePurchase

        lp = (
            db.query(LeaguePurchase)
            .filter_by(league_id=league.id, season_year=active_year(db, league.id))
            .first()
        )
        member_limit = lp.member_limit if lp else LEAGUE_MEMBER_CAP
        if approved_count >= member_limit:
            raise HTTPException(
                status_code=422,
                detail="This league is currently full and not accepting new members. "
                "Contact the league manager to request a spot.",
            )

    initial_status = (
        LeagueMemberStatus.APPROVED.value
        if should_auto_approve
        else LeagueMemberStatus.PENDING.value
    )

    membership = LeagueMember(
        league_id=league.id,
        user_id=current_user.id,
        role=LeagueMemberRole.MEMBER.value,
        status=initial_status,
    )
    db.add(membership)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="You already have a pending or approved membership for this league.",
        )
    db.refresh(membership)
    membership.user = current_user
    return membership


# ---------------------------------------------------------------------------
# League detail & membership management
# ---------------------------------------------------------------------------


@router.get("/{league_id}", response_model=LeagueOut)
def get_league(
    league_and_member: tuple[League, LeagueMember | None] = Depends(require_season_viewer),
    season: int | None = Query(default=None),
    db: Session = Depends(get_db),
):
    """
    Return league details including invite_code. Requires approved membership.

    With `?season=`, the penalty is the one that season was played with.
    """
    league, membership = league_and_member
    out = LeagueOut.model_validate(league)
    if season is not None:
        viewed = get_viewed_season(season, league, db)
        if viewed.no_pick_penalty is not None:
            out.no_pick_penalty = viewed.no_pick_penalty
    if membership is None:  # Left the league, and is looking back at a season they played
        out.invite_code = ""
    return out


@router.get("/{league_id}/seasons", response_model=list[int])
def list_past_seasons(
    league_and_member: tuple[League, LeagueMember] = Depends(require_league_member),
    db: Session = Depends(get_db),
):
    """Years this league played before the active season, newest first."""
    league, _ = league_and_member
    rows = (
        db.query(Season.year)
        .filter_by(league_id=league.id, is_active=False)
        .order_by(Season.year.desc())
    )
    return [r.year for r in rows]


@router.get("/{league_id}/renewal", response_model=RenewalOut)
def get_renewal(
    league_and_member: tuple[League, LeagueMember] = Depends(require_league_member),
    season: Season = Depends(get_active_season),
    db: Session = Depends(get_db),
):
    """Whether the league can start its next season. Members see this too, to know what's up."""
    league, _ = league_and_member
    over = close_if_over(db, league, season)
    db.commit()
    purchase = (
        db.query(LeaguePurchase).filter_by(league_id=league.id, season_year=season.year).first()
    )
    return RenewalOut(
        season_year=season.year,
        season_over=over,
        next_season_year=next_season_year(db, season),
        member_count=db.query(LeagueMember)
        .filter_by(league_id=league.id, status=LeagueMemberStatus.APPROVED.value)
        .count(),
        tier=purchase.tier if purchase else None,
        is_free=league.is_admin_league,
    )


@router.post("/{league_id}/renew", response_model=LeagueOut)
def renew_free_league(
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    season: Season = Depends(get_active_season),
    db: Session = Depends(get_db),
):
    """Start the next season of an admin league, which doesn't pay. Others go through Stripe."""
    league, _ = league_and_manager
    if not league.is_admin_league:
        raise HTTPException(status_code=403, detail="This league needs a plan for its next season")
    year = next_season_year(db, season)
    if year is None or not close_if_over(db, league, season):
        raise HTTPException(status_code=422, detail="The next season can't start yet")
    start_season(db, league, year)
    now = datetime.datetime.now(datetime.UTC)
    plan = dict(
        league_id=league.id,
        season_year=year,
        tier="elite",
        member_limit=500,
        amount_cents=0,
        paid_at=now,
    )
    db.add(LeaguePurchase(**plan))
    db.add(LeaguePurchaseEvent(**plan, event_type="initial"))
    db.commit()
    db.refresh(league)
    return league


@router.patch("/{league_id}", response_model=LeagueOut)
def update_league(
    body: LeagueUpdate,
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    db: Session = Depends(get_db),
):
    """Update league name or no_pick_penalty. Requires league manager."""
    league, _ = league_and_manager
    # Before any change, so a finished season keeps its members and penalty.
    close_if_over(db, league, active_season(db, league.id))
    if body.name is not None:
        league.name = body.name
    if body.no_pick_penalty is not None:
        league.no_pick_penalty = body.no_pick_penalty
    if body.accepting_requests is not None:
        league.accepting_requests = body.accepting_requests

    # --- Auto-accept toggle ---
    if body.auto_accept_requests is not None:
        # Turning ON: validate that batch-accepting all pending requests won't
        # exceed the league's member limit.
        if body.auto_accept_requests and not league.auto_accept_requests:
            pending_count = (
                db.query(LeagueMember)
                .filter_by(league_id=league.id, status=LeagueMemberStatus.PENDING.value)
                .count()
            )
            approved_count = (
                db.query(LeagueMember)
                .filter_by(league_id=league.id, status=LeagueMemberStatus.APPROVED.value)
                .count()
            )
            lp = (
                db.query(LeaguePurchase)
                .filter_by(
                    league_id=league.id,
                    season_year=active_year(db, league.id),
                )
                .first()
            )
            member_limit = lp.member_limit if lp else 500
            total_after = approved_count + pending_count
            if total_after > member_limit:
                raise HTTPException(
                    status_code=422,
                    detail=(
                        f"Cannot enable auto-accept: accepting all {pending_count} pending "
                        f"request{'s' if pending_count != 1 else ''} would bring the league to "
                        f"{total_after} members, exceeding your plan limit of {member_limit}. "
                        "Deny some pending requests or upgrade your plan first."
                    ),
                )
            # Batch-accept all pending requests.
            if pending_count > 0:
                db.query(LeagueMember).filter_by(
                    league_id=league.id, status=LeagueMemberStatus.PENDING.value
                ).update({"status": LeagueMemberStatus.APPROVED.value}, synchronize_session="fetch")

        league.auto_accept_requests = body.auto_accept_requests

    db.commit()
    db.refresh(league)
    return league


@router.delete("/{league_id}", status_code=204)
def delete_league(
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    db: Session = Depends(get_db),
):
    """
    Permanently delete a league and all associated data. Requires league manager. Cannot be undone.

    Uses explicit bulk DELETEs in FK-safe order (leaf tables first). Avoids relying on ORM
    cascade because PlayoffDraftPreference has two delete-orphan parents (pod + pod_member),
    which SQLAlchemy can reject. Subqueries walk the playoff hierarchy:
      league → playoff_configs → playoff_rounds → playoff_pods
                                                  ↳ playoff_pod_members → playoff_draft_preferences
                                                  ↳ playoff_picks
                                                  ↳ playoff_draft_preferences
    Regular tables: picks → seasons → league_members → league_tournaments → league.
    """
    league, manager = league_and_manager
    log.warning(
        "League deleted: league_id=%s name=%r by user_id=%s",
        league.id,
        league.name,
        manager.user_id,
    )

    # Snapshot the league into deleted_leagues so financial records survive.
    deleted_league = DeletedLeague(
        id=league.id,
        name=league.name,
        created_by=league.created_by,
        created_at=league.created_at,
        deleted_by=manager.user_id,
    )
    db.add(deleted_league)
    db.flush()  # Write deleted_league row before updating FKs below.

    # Point any purchase records at the audit row so they survive the league deletion.
    db.query(LeaguePurchase).filter(LeaguePurchase.league_id == league.id).update(
        {"deleted_league_id": deleted_league.id}, synchronize_session=False
    )
    db.query(LeaguePurchaseEvent).filter(LeaguePurchaseEvent.league_id == league.id).update(
        {"deleted_league_id": deleted_league.id}, synchronize_session=False
    )

    # Build subquery chains for playoff tables (no direct league_id FK below playoff_configs).
    config_ids = (
        db.query(PlayoffConfig.id).filter(PlayoffConfig.league_id == league.id).scalar_subquery()
    )
    round_ids = (
        db.query(PlayoffRound.id)
        .filter(PlayoffRound.playoff_config_id.in_(config_ids))
        .scalar_subquery()
    )
    pod_ids = (
        db.query(PlayoffPod.id).filter(PlayoffPod.playoff_round_id.in_(round_ids)).scalar_subquery()
    )

    # Leaf playoff tables first (both FKs point at pods/pod_members — delete before those).
    db.query(PlayoffDraftPreference).filter(PlayoffDraftPreference.pod_id.in_(pod_ids)).delete(
        synchronize_session=False
    )
    db.query(PlayoffPick).filter(PlayoffPick.pod_id.in_(pod_ids)).delete(synchronize_session=False)
    # Pod members reference pods.
    db.query(PlayoffPodMember).filter(PlayoffPodMember.pod_id.in_(pod_ids)).delete(
        synchronize_session=False
    )
    # Pods reference rounds; rounds reference configs.
    db.query(PlayoffPod).filter(PlayoffPod.playoff_round_id.in_(round_ids)).delete(
        synchronize_session=False
    )
    db.query(PlayoffRound).filter(PlayoffRound.playoff_config_id.in_(config_ids)).delete(
        synchronize_session=False
    )
    db.query(PlayoffConfig).filter(PlayoffConfig.league_id == league.id).delete(
        synchronize_session=False
    )

    # Regular-season picks reference league + season.
    db.query(Pick).filter(Pick.league_id == league.id).delete(synchronize_session=False)
    # Seasons reference league; their member lists reference them.
    season_ids = db.query(Season.id).filter(Season.league_id == league.id).scalar_subquery()
    db.query(SeasonMember).filter(SeasonMember.season_id.in_(season_ids)).delete(
        synchronize_session=False
    )
    db.query(Season).filter(Season.league_id == league.id).delete(synchronize_session=False)
    # Join/membership tables reference league.
    db.query(LeagueMember).filter(LeagueMember.league_id == league.id).delete(
        synchronize_session=False
    )
    db.query(LeagueTournament).filter(LeagueTournament.league_id == league.id).delete(
        synchronize_session=False
    )

    db.delete(league)
    db.commit()


@router.get("/{league_id}/members", response_model=list[LeagueMemberOut])
def list_members(
    league_and_member: tuple[League, LeagueMember] = Depends(require_league_member),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    db: Session = Depends(get_db),
):
    """List approved members of a league. Requires membership."""
    league, _ = league_and_member
    return (
        db.query(LeagueMember)
        .filter_by(league_id=league.id, status=LeagueMemberStatus.APPROVED.value)
        .options(joinedload(LeagueMember.user))
        .all()
    )


@router.get("/{league_id}/roster", response_model=list[RosterMemberOut])
def get_roster(
    league_and_member: tuple[League, LeagueMember | None] = Depends(require_season_viewer),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    season: Season = Depends(get_viewed_season),
    db: Session = Depends(get_db),
):
    """Return roster for all approved members.

    Emails are only included for league managers. Regular members see
    display_name, first_name, and last_name only.
    """
    league, current_member = league_and_member
    is_manager = (
        current_member is not None and current_member.role == LeagueMemberRole.MANAGER.value
    )
    members = season_members(db, season)
    return sorted(
        [
            RosterMemberOut(
                user_id=str(m.user.id),
                display_name=m.user.display_name,
                first_name=m.user.first_name,
                last_name=m.user.last_name,
                email=m.user.email if is_manager else None,
                role=m.role,
                joined_at=m.joined_at.isoformat() if m.joined_at else "",
            )
            for m in members
        ],
        key=lambda r: r.display_name.strip().lower(),
    )


@router.patch("/{league_id}/members/{user_id}/role", response_model=LeagueMemberOut)
def update_member_role(
    user_id: uuid.UUID,
    body: RoleUpdate,
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    db: Session = Depends(get_db),
):
    """Change an approved member's role. Requires league manager."""
    league, _ = league_and_manager

    if body.role not in (LeagueMemberRole.MANAGER.value, LeagueMemberRole.MEMBER.value):
        raise HTTPException(status_code=400, detail="Role must be 'manager' or 'member'")

    membership = (
        db.query(LeagueMember)
        .filter_by(
            league_id=league.id,
            user_id=user_id,
            status=LeagueMemberStatus.APPROVED.value,
        )
        .options(joinedload(LeagueMember.user))
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Member not found")

    close_if_over(db, league, active_season(db, league.id))
    if body.role != LeagueMemberRole.MANAGER.value:
        require_another_manager(db, league.id, user_id)
    membership.role = body.role
    db.commit()
    db.refresh(membership)
    return membership


# ---------------------------------------------------------------------------
# Member removal helpers
# ---------------------------------------------------------------------------


def _remove_member_picks_and_playoff(db: Session, league: League, user_id: uuid.UUID) -> None:
    """
    Clean up season data for a member leaving or being removed from a league.

    Handles three cases from the rules:
      1. Regular season: deletes all Pick records for the current season.
      2. Playoffs, member NOT in playoffs: same — picks deleted, no bracket impact.
      3. Playoffs, member IS in playoffs: the pod slot is preserved (bracket
         structure is never reshuffled). Picks and preference lists are deleted
         so all their slots score as no-picks. The PlayoffPodMember row is kept
         but marked is_eliminated=True so the vacant slot can never win the pod,
         regardless of how other members score.

    Only non-completed playoff rounds are affected. Rounds that have already been
    scored and advanced are left entirely intact — prior-round picks, scores, and
    winner records are permanent history and must not change.

    Called from both leave_league() and remove_member() so both paths are
    identical in their cleanup behavior.
    """
    season = active_season(db, league.id)
    if not season or close_if_over(db, league, season):
        return  # A finished season keeps its picks and results.

    # 1. Delete all regular-season picks for this user in this league/season.
    db.query(Pick).filter_by(
        league_id=league.id,
        user_id=user_id,
        season_id=season.id,
    ).delete()

    # 2. Vacate playoff pod slots for this season (if any).
    #    A member may appear in multiple pods (one per round they reached).
    #    We keep the PlayoffPodMember row so the bracket is unchanged, but
    #    clear picks/preferences and mark the slot ineligible to win.
    #
    #    Only non-completed rounds are touched. Completed rounds (already scored
    #    and advanced) are left entirely intact — picks, scores, and winner
    #    records from prior rounds are permanent history.
    config = db.query(PlayoffConfig).filter_by(league_id=league.id, season_id=season.id).first()
    if config:
        pod_members = (
            db.query(PlayoffPodMember)
            .join(PlayoffPod, PlayoffPodMember.pod_id == PlayoffPod.id)
            .join(PlayoffRound, PlayoffPod.playoff_round_id == PlayoffRound.id)
            .filter(
                PlayoffRound.playoff_config_id == config.id,
                PlayoffPodMember.user_id == user_id,
                PlayoffRound.status != "completed",
            )
            .all()
        )
        for pm in pod_members:
            # Delete resolved picks (no ORM cascade from pod_member → picks).
            db.query(PlayoffPick).filter_by(pod_member_id=pm.id).delete()
            # Delete submitted preferences (also no cascade, explicit delete).
            db.query(PlayoffDraftPreference).filter_by(pod_member_id=pm.id).delete()
            # Mark the slot ineligible — _determine_pod_winner skips is_eliminated=True.
            pm.is_eliminated = True

    # Auto-shrink playoff bracket size when the regular season has not yet ended.
    # Once the last regular season tournament completes, the schedule (and bracket
    # size) is locked — departing members' slots stay open as a bye instead.
    #
    # We reuse the same schedule-lock condition used in the PUT /tournaments
    # endpoint: find the last non-playoff tournament for this league and check
    # whether it is already completed.
    if config:
        _playoff_ids = _playoff_tournament_ids_for_league(season, db)
        _rsq = (
            db.query(Tournament)
            .join(LeagueTournament, LeagueTournament.tournament_id == Tournament.id)
            .filter(LeagueTournament.league_id == league.id, in_season(season))
        )
        if _playoff_ids:
            _rsq = _rsq.filter(Tournament.id.notin_(_playoff_ids))
        _last_rs = _rsq.order_by(Tournament.start_date.desc()).first()
        _schedule_locked = bool(_last_rs and _last_rs.status == TournamentStatus.COMPLETED.value)

        if not _schedule_locked:
            # Count remaining approved members, excluding the one who is leaving.
            remaining = (
                db.query(LeagueMember)
                .filter(
                    LeagueMember.league_id == league.id,
                    LeagueMember.status == LeagueMemberStatus.APPROVED.value,
                    LeagueMember.user_id != user_id,
                )
                .count()
            )
            if config.playoff_size > 0 and remaining < config.playoff_size:
                # Reduce to the largest valid bracket size (power of 2) that fits.
                valid_sizes = [2, 4, 8, 16, 32]
                new_size = max((s for s in valid_sizes if s <= remaining), default=0)
                config.playoff_size = new_size

    db.flush()


@router.delete("/{league_id}/members/me", status_code=204)
def leave_league(
    league_and_member: tuple[League, LeagueMember] = Depends(require_league_member),
    db: Session = Depends(get_db),
):
    """Allow any approved member to leave a league voluntarily."""
    league, membership = league_and_member
    require_another_manager(db, league.id, membership.user_id)
    log.info("Member left: league_id=%s user_id=%s", league.id, membership.user_id)
    _remove_member_picks_and_playoff(db, league, membership.user_id)
    db.delete(membership)
    invalidate_standings_cache_for_league(db, league.id)
    db.commit()


@router.delete("/{league_id}/members/{user_id}", status_code=204)
def remove_member(
    user_id: uuid.UUID,
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    db: Session = Depends(get_db),
):
    """Remove an approved member from a league. Requires league manager."""
    league, manager_membership = league_and_manager
    log.info(
        "Member removed: league_id=%s target_user_id=%s by manager_user_id=%s",
        league.id,
        user_id,
        manager_membership.user_id,
    )

    if user_id == manager_membership.user_id:
        raise HTTPException(status_code=400, detail="You cannot remove yourself from the league")

    membership = (
        db.query(LeagueMember)
        .filter_by(
            league_id=league.id,
            user_id=user_id,
            status=LeagueMemberStatus.APPROVED.value,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Member not found")

    _remove_member_picks_and_playoff(db, league, user_id)
    db.delete(membership)
    invalidate_standings_cache_for_league(db, league.id)
    db.commit()


# ---------------------------------------------------------------------------
# Join request management (manager only)
# ---------------------------------------------------------------------------


@router.get("/{league_id}/requests", response_model=list[LeagueMemberOut])
def list_join_requests(
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    db: Session = Depends(get_db),
):
    """List pending join requests. Requires league manager."""
    league, _ = league_and_manager
    return (
        db.query(LeagueMember)
        .filter_by(league_id=league.id, status=LeagueMemberStatus.PENDING.value)
        .options(joinedload(LeagueMember.user))
        .all()
    )


@router.post("/{league_id}/requests/{user_id}/approve", response_model=LeagueMemberOut)
def approve_join_request(
    user_id: uuid.UUID,
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    db: Session = Depends(get_db),
):
    """Approve a pending join request. Requires league manager."""
    league, _ = league_and_manager
    close_if_over(db, league, active_season(db, league.id))

    membership = (
        db.query(LeagueMember)
        .filter_by(
            league_id=league.id,
            user_id=user_id,
            status=LeagueMemberStatus.PENDING.value,
        )
        .options(joinedload(LeagueMember.user))
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Pending request not found")

    # Serialize concurrent approvals: lock the league row so two managers cannot
    # both read the same approved_count, both pass the limit check, and both commit
    # — which would silently exceed the tier's member cap.
    db.query(League).filter_by(id=league.id).with_for_update().first()

    # Guard: league member cap — checked here so admins can't accidentally exceed it
    # by approving multiple pending requests when the league is nearly full.
    approved_count = (
        db.query(LeagueMember)
        .filter_by(league_id=league.id, status=LeagueMemberStatus.APPROVED.value)
        .count()
    )
    member_limit = purchase.member_limit if purchase else 500
    if approved_count >= member_limit:
        raise HTTPException(
            status_code=400,
            detail=(
                f"This league has reached its member limit of {member_limit}. "
                "Upgrade your plan or remove a member before approving new ones."
            ),
        )

    # Guard: per-user league cap — the requestor may have joined other leagues since
    # this request was submitted. Prevents a race condition where a user submits multiple
    # pending requests and gets approved into more than USER_LEAGUE_CAP leagues.
    user_league_count = (
        _current_memberships(db, user_id)
        .filter(LeagueMember.status == LeagueMemberStatus.APPROVED.value)
        .count()
    )
    if user_league_count >= USER_LEAGUE_CAP:
        raise HTTPException(
            status_code=400,
            detail=(
                f"Cannot approve: this member is already in {USER_LEAGUE_CAP} leagues "
                "(the maximum). They must leave a league first."
            ),
        )

    membership.status = LeagueMemberStatus.APPROVED.value
    invalidate_standings_cache_for_league(db, league.id)
    db.commit()
    db.refresh(membership)
    return membership


@router.delete("/{league_id}/requests/me", status_code=204)
def cancel_my_join_request(
    league: League = Depends(get_league_or_404),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Cancel the current user's own pending join request."""
    membership = (
        db.query(LeagueMember)
        .filter_by(
            league_id=league.id,
            user_id=current_user.id,
            status=LeagueMemberStatus.PENDING.value,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="No pending request found")

    db.delete(membership)
    db.commit()


@router.delete("/{league_id}/requests/{user_id}", status_code=204)
def deny_join_request(
    user_id: uuid.UUID,
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    db: Session = Depends(get_db),
):
    """
    Deny and delete a pending join request. Requires league manager.
    Denied requests are deleted rather than stored to keep the table clean
    and allow the user to request again later if needed.
    """
    league, _ = league_and_manager

    membership = (
        db.query(LeagueMember)
        .filter_by(
            league_id=league.id,
            user_id=user_id,
            status=LeagueMemberStatus.PENDING.value,
        )
        .first()
    )
    if not membership:
        raise HTTPException(status_code=404, detail="Pending request not found")

    db.delete(membership)
    db.commit()


# ---------------------------------------------------------------------------
# Tournament schedule
# ---------------------------------------------------------------------------


def _playoff_tournament_ids_for_league(season: Season, db: Session) -> frozenset[uuid.UUID]:
    """Return the set of tournament IDs that are playoff rounds in this season.

    Two sources are combined so the result is correct at every stage of the
    playoff lifecycle:

    1. PlayoffRound.tournament_id records — authoritative once the admin opens
       each round (via POST /playoff/rounds/{id}/open). These are only populated
       after the bracket has been initialised.

    2. Computed from PlayoffConfig: the last N scheduled league tournaments
       (excluding the globally-next upcoming, which is the current pick week)
       where N = required rounds for the bracket size. This handles the period
       before any PlayoffRound records exist and serves as a fallback.

    A tournament is marked is_playoff_round=True if it appears in either source.
    Mirrors the savedPlayoffRoundMap logic in the frontend ManageLeague component.
    """
    ids: set[uuid.UUID] = set()

    # ── Source 1: explicit PlayoffRound assignments ──────────────────────────
    explicit = (
        db.query(PlayoffRound.tournament_id)
        .join(PlayoffConfig, PlayoffRound.playoff_config_id == PlayoffConfig.id)
        .filter(
            PlayoffConfig.season_id == season.id,
            PlayoffRound.tournament_id.isnot(None),
        )
        .all()
    )
    ids.update(row.tournament_id for row in explicit)

    # ── Source 2: computed from playoff config ───────────────────────────────
    config = db.query(PlayoffConfig).filter_by(season_id=season.id).first()
    if config and config.playoff_size >= 2:
        # Mirror _required_rounds() from playoff.py — log2 of bracket size.
        required = 4 if config.playoff_size == 32 else int(math.log2(config.playoff_size))

        # Exclude the globally-next upcoming tournament (the current pick week)
        # unless a tournament is currently in-progress. When one is live, the
        # next scheduled tournament's pick window hasn't opened yet, so it is
        # still a valid playoff candidate.
        has_in_progress = db.query(
            db.query(LeagueTournament)
            .filter_by(league_id=season.league_id)
            .join(LeagueTournament.tournament)
            .filter(Tournament.status == TournamentStatus.IN_PROGRESS.value, in_season(season))
            .exists()
        ).scalar()

        next_upcoming_id = None
        if not has_in_progress:
            next_upcoming = (
                db.query(Tournament)
                .filter(Tournament.status == TournamentStatus.SCHEDULED.value)
                .order_by(Tournament.start_date.asc())
                .first()
            )
            next_upcoming_id = next_upcoming.id if next_upcoming else None

        candidates_q = (
            db.query(LeagueTournament)
            .filter_by(league_id=season.league_id)
            .join(LeagueTournament.tournament)
            .filter(Tournament.status == TournamentStatus.SCHEDULED.value, in_season(season))
        )
        if next_upcoming_id is not None:
            candidates_q = candidates_q.filter(Tournament.id != next_upcoming_id)

        # Last N by start_date ascending = the playoff rounds.
        rows = candidates_q.order_by(Tournament.start_date.asc()).all()
        for row in rows[-required:]:
            ids.add(row.tournament.id)

    return frozenset(ids)


def _build_league_tournament_out(
    row: LeagueTournament,
    db: Session,
    playoff_ids: frozenset[uuid.UUID] = frozenset(),
) -> LeagueTournamentOut:
    """Build a LeagueTournamentOut from a LeagueTournament row, resolving effective_multiplier.

    all_r1_teed_off is only computed for in-progress tournaments (checking the DB
    for the last Round 1 tee time). For scheduled or completed tournaments it is
    always False — the value is irrelevant outside the in-progress window.

    is_playoff_round is True when the tournament is assigned to a PlayoffRound for
    this league. Pass playoff_ids from _playoff_tournament_ids_for_league() so the
    check is O(1) without an extra DB hit per row.
    """
    t = row.tournament
    effective = row.multiplier if row.multiplier is not None else 1.0
    # Check tee times for both in_progress and scheduled tournaments — the scraper
    # may not have flipped the status to in_progress yet even though R1 has started.
    # For scheduled tournaments, all_r1_teed_off will return False if no tee times
    # exist yet (field not synced), so this is safe.
    check_tee_times = t.status in (
        TournamentStatus.IN_PROGRESS.value,
        TournamentStatus.SCHEDULED.value,
    )
    # Check earnings completeness for completed tournaments.
    check_earnings = t.status == TournamentStatus.COMPLETED.value
    if check_earnings:
        from app.services.scraper import _all_earnings_available

        earnings_available = _all_earnings_available(db, str(t.id))
    else:
        earnings_available = True

    return LeagueTournamentOut(
        id=t.id,
        pga_tour_id=t.pga_tour_id,
        name=t.name,
        start_date=t.start_date,
        end_date=t.end_date,
        purse_usd=t.purse_usd,
        status=t.status,
        is_team_event=t.is_team_event,
        effective_multiplier=effective,
        all_r1_teed_off=_all_r1_teed_off(db, t.id) if check_tee_times else False,
        is_playoff_round=t.id in playoff_ids,
        scoring_pending=not earnings_available,
    )


@router.get("/{league_id}/tournaments", response_model=list[LeagueTournamentOut])
def get_league_tournaments(
    league_and_member: tuple[League, LeagueMember | None] = Depends(require_season_viewer),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    season: Season = Depends(get_viewed_season),
    db: Session = Depends(get_db),
):
    """
    Return the tournaments selected for this league's schedule, sorted by
    start_date ascending. Each tournament includes effective_multiplier, which
    resolves to the league's per-tournament override or the global default.
    Returns [] if the admin hasn't configured the schedule yet.
    """
    league, _ = league_and_member
    rows = (
        db.query(LeagueTournament)
        .filter_by(league_id=league.id)
        .join(LeagueTournament.tournament)
        .filter(in_season(season))
        .order_by(Tournament.start_date.asc())
        .all()
    )
    playoff_ids = _playoff_tournament_ids_for_league(season, db)
    return [_build_league_tournament_out(row, db, playoff_ids) for row in rows]


class TournamentScheduleItem(BaseModel):
    tournament_id: uuid.UUID
    multiplier: float | None = None  # None defaults to 1.0 at scoring time

    @field_validator("multiplier")
    @classmethod
    def multiplier_must_be_valid(cls, v: float | None) -> float | None:
        if v is not None and v not in (1.0, 1.5, 2.0):
            raise ValueError("multiplier must be 1.0, 1.5, or 2.0")
        return v


class TournamentScheduleUpdate(BaseModel):
    tournaments: list[TournamentScheduleItem]


@router.put("/{league_id}/tournaments", response_model=list[LeagueTournamentOut])
def update_league_tournaments(
    body: TournamentScheduleUpdate,
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    season: Season = Depends(require_open_season),
    db: Session = Depends(get_db),
):
    """
    Atomically replace the league's tournament schedule.

    Accepts a full list of {tournament_id, multiplier} objects.
    Multiplier may be null to inherit the tournament's global default.

    Validation:
    - Schedule is locked once the last regular season tournament is completed
      — no further changes are allowed.
    - At most one tournament per ISO calendar week (same week = same ISO year+week).
    - If the league has a pending playoff config, the new schedule must include
      enough future (scheduled) tournaments to fill the bracket. Playoff rounds
      are automatically the last N scheduled tournaments — no explicit flag needed.

    All completed tournaments are re-scored after save.

    Requires league manager.
    """
    league, _ = league_and_manager

    tournament_ids = [item.tournament_id for item in body.tournaments]

    # Verify all requested tournament IDs actually exist; build lookup dict.
    tournament_map: dict = {}
    if tournament_ids:
        rows = db.query(Tournament).filter(Tournament.id.in_(tournament_ids)).all()
        if len(rows) != len(tournament_ids):
            raise HTTPException(status_code=422, detail="One or more tournament IDs not found")
        tournament_map = {t.id: t for t in rows}

    # Rule: all tournaments must fall within the active season's calendar year.
    if season:
        for t in tournament_map.values():
            if t.start_date.year != season.year:
                raise HTTPException(
                    status_code=422,
                    detail=(
                        f"{t.name!r} starts in {t.start_date.year}, but the active season is "
                        f"{season.year} — only tournaments from that year can be scheduled"
                    ),
                )

        # Rule: schedule locks when the first playoff round's pick window opens
        # (Round 1 moves to "drafting" the moment the bracket is seeded).
        # If no playoff is configured, the schedule never locks.
        # Only checked when an active season exists — playoffs require a season.
        first_draft_open = (
            db.query(PlayoffRound)
            .join(PlayoffConfig, PlayoffRound.playoff_config_id == PlayoffConfig.id)
            .filter(
                PlayoffConfig.league_id == league.id,
                PlayoffConfig.season_id == season.id,
                PlayoffRound.round_number == 1,
                PlayoffRound.status != "pending",
            )
            .first()
        )
        if first_draft_open:
            raise HTTPException(
                status_code=422,
                detail=(
                    "Schedule is locked — the preference window for the first playoff round is open"
                ),
            )

    # Rule: only one tournament per ISO calendar week.
    week_map: dict[tuple[int, int], str] = {}
    for item in body.tournaments:
        t = tournament_map.get(item.tournament_id)
        if t:
            iso = t.start_date.isocalendar()
            key = (iso.year, iso.week)
            if key in week_map:
                raise HTTPException(
                    status_code=422,
                    detail=(
                        f"Schedule cannot include more than one tournament per calendar week "
                        f"({week_map[key]!r} and {t.name!r} are in the same week)"
                    ),
                )
            week_map[key] = t.name

    # If a pending playoff config exists, ensure the new schedule has enough
    # eligible future tournaments (scheduled, not the current week's tournament).
    playoff_config = (
        db.query(PlayoffConfig)
        .join(Season, PlayoffConfig.season_id == Season.id)
        .filter(PlayoffConfig.league_id == league.id, Season.is_active.is_(True))
        .first()
    )
    if playoff_config and playoff_config.status == "pending" and playoff_config.playoff_size > 0:
        if playoff_config.playoff_size == 32:
            required = 4
        else:
            required = int(math.log2(playoff_config.playoff_size))

        # Exclude the next upcoming tournament only when no league tournament is in
        # progress. While in progress, picks for the next tournament haven't opened
        # yet, so it remains eligible as a playoff round.
        has_in_progress = any(
            tournament_map[item.tournament_id].status == TournamentStatus.IN_PROGRESS.value
            for item in body.tournaments
            if tournament_map.get(item.tournament_id)
        )

        next_upcoming_id = None
        if not has_in_progress:
            next_upcoming = (
                db.query(Tournament)
                .filter(Tournament.status == TournamentStatus.SCHEDULED.value)
                .order_by(Tournament.start_date.asc())
                .first()
            )
            next_upcoming_id = next_upcoming.id if next_upcoming else None

        eligible = sum(
            1
            for item in body.tournaments
            if tournament_map.get(item.tournament_id)
            and tournament_map[item.tournament_id].status == TournamentStatus.SCHEDULED.value
            and (
                next_upcoming_id is None
                or tournament_map[item.tournament_id].id != next_upcoming_id
            )
        )
        if eligible < required:
            raise HTTPException(
                status_code=422,
                detail=(
                    f"Schedule must include at least {required} future tournament(s) for the "
                    f"{playoff_config.playoff_size}-player playoff bracket (found {eligible})"
                ),
            )

    # Snapshot old multipliers before deleting — used to detect changes and
    # skip unnecessary re-scoring of completed tournaments.
    old_rows = (
        db.query(LeagueTournament)
        .filter_by(league_id=league.id)
        .join(LeagueTournament.tournament)
        .filter(in_season(season))
        .all()
    )
    old_multipliers = {row.tournament_id: row.multiplier for row in old_rows}

    # Atomic replace: delete this season's selections, insert new ones.
    db.query(LeagueTournament).filter(LeagueTournament.id.in_([r.id for r in old_rows])).delete()
    for item in body.tournaments:
        db.add(
            LeagueTournament(
                league_id=league.id,
                tournament_id=item.tournament_id,
                multiplier=item.multiplier,
            )
        )
    db.commit()

    # Re-score only completed tournaments whose multiplier actually changed.
    # Uses rescore_league_picks (pure SQL, no ESPN calls) instead of
    # score_picks to keep the endpoint fast and avoid cross-league side effects.
    # Skips per-tournament standings refresh — we do one batch refresh below.
    from app.services.scoring import rescore_league_picks

    for item in body.tournaments:
        tournament = tournament_map.get(item.tournament_id)
        if not tournament or tournament.status != TournamentStatus.COMPLETED.value:
            continue
        if old_multipliers.get(item.tournament_id) != item.multiplier:
            rescore_league_picks(db, tournament.id, league.id, skip_standings_refresh=True)

    # Single standings refresh covers both re-scored picks and schedule changes
    # that affect missed-pick penalty calculations.
    from app.services.scoring import refresh_standings_cache_for_league

    refresh_standings_cache_for_league(db, league.id)

    rows = (
        db.query(LeagueTournament)
        .filter_by(league_id=league.id)
        .join(LeagueTournament.tournament)
        .filter(in_season(season))
        .order_by(Tournament.start_date.asc())
        .all()
    )
    playoff_ids = _playoff_tournament_ids_for_league(season, db)
    return [_build_league_tournament_out(row, db, playoff_ids) for row in rows]


# ---------------------------------------------------------------------------
# Manager email to league
# ---------------------------------------------------------------------------


@router.post(
    "/{league_id}/send-email",
    status_code=202,
    response_model=LeagueEmailOut,
)
@limiter.limit("1/day")
def send_league_email(
    request: Request,
    body: SendLeagueEmailRequest,
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Manager: send an email to league members.

    recipient_user_ids selects specific members. Empty list = all opted-in
    members. Members who have disabled manager_emails_enabled are excluded
    regardless.

    The email is sent asynchronously via the SQS worker. Returns 202 with
    the audit record. Limited to 1 email per league per day (DB-enforced).
    """
    from datetime import UTC, timedelta

    league, _ = league_and_manager

    # DB-enforced: 1 email per league per 24 hours.
    recent = (
        db.query(LeagueEmail)
        .filter(
            LeagueEmail.league_id == league.id,
            LeagueEmail.created_at >= datetime.datetime.now(UTC) - timedelta(hours=24),
        )
        .first()
    )
    if recent:
        raise HTTPException(
            status_code=422,
            detail="You can only send one email per day. Please try again later.",
        )

    # Query opted-in approved members.
    members = (
        db.query(LeagueMember)
        .filter_by(
            league_id=league.id,
            status=LeagueMemberStatus.APPROVED.value,
        )
        .options(joinedload(LeagueMember.user))
        .all()
    )
    opted_in = [m for m in members if m.user.manager_emails_enabled]

    # Filter to selected recipients if specified.
    if body.recipient_user_ids:
        selected_ids = set(body.recipient_user_ids)
        recipients = [m for m in opted_in if m.user_id in selected_ids]
    else:
        recipients = opted_in

    if not recipients:
        raise HTTPException(
            status_code=422,
            detail="No eligible recipients. Members may have opted out.",
        )

    # Create audit record.
    email_record = LeagueEmail(
        league_id=league.id,
        sender_id=current_user.id,
        subject=body.subject,
        body=body.body,
        recipient_count=len(recipients),
    )
    db.add(email_record)
    db.commit()
    db.refresh(email_record)

    # Publish SQS event for async sending.
    import os

    if os.environ.get("SQS_QUEUE_URL"):
        from app.services.sqs import publish

        try:
            publish(
                "LEAGUE_EMAIL_SEND",
                league_email_id=str(email_record.id),
            )
        except Exception as exc:
            log.error(
                "Failed to publish LEAGUE_EMAIL_SEND for %s: %s",
                str(email_record.id),
                exc,
            )
    else:
        # No SQS — send inline (local dev).
        from app.services.email import send_manager_league_email

        for m in recipients:
            try:
                send_manager_league_email(
                    to_email=m.user.email,
                    member_name=m.user.display_name,
                    league_name=league.name,
                    sender_name=current_user.display_name,
                    subject=body.subject,
                    body=body.body,
                    league_id=str(league.id),
                )
            except Exception as exc:
                log.error(
                    "Inline email send failed for %s: %s",
                    m.user.email,
                    exc,
                )

    log.info(
        "League email queued: league=%s sender=%s recipients=%d subject=%r",
        str(league.id),
        str(current_user.id),
        len(recipients),
        body.subject,
    )
    return email_record


@router.get(
    "/{league_id}/emails",
    response_model=list[LeagueEmailOut],
)
def get_league_emails(
    league_and_manager: tuple[League, LeagueMember] = Depends(require_league_manager),
    purchase: LeaguePurchase | None = Depends(require_active_purchase),
    db: Session = Depends(get_db),
):
    """Manager: list recent emails sent to this league (last 20)."""
    league, _ = league_and_manager
    return (
        db.query(LeagueEmail)
        .filter_by(league_id=league.id)
        .order_by(LeagueEmail.created_at.desc())
        .limit(20)
        .all()
    )
