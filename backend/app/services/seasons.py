"""
Season lifecycle: when a season is over, closing it, and starting the next one.

A league keeps one row in `leagues` for life and one `seasons` row per year it plays.
The active season stays active after its last tournament, so results stay visible, until a
manager starts the next one. A tournament belongs to the season of its calendar year.
"""

import logging
import re
import uuid
from datetime import UTC, date, datetime, timedelta

from fastapi import HTTPException
from sqlalchemy import extract
from sqlalchemy import func as sqlfunc
from sqlalchemy.orm import Session, joinedload

from app.models import (
    League,
    LeagueMember,
    LeagueMemberRole,
    LeagueMemberStatus,
    LeagueTournament,
    Pick,
    PlayoffConfig,
    PlayoffRound,
    Season,
    SeasonMember,
    Tournament,
    TournamentStatus,
)

log = logging.getLogger(__name__)

# A result that never arrives must not keep a league from ever starting its next season.
RESULTS_WAIT = timedelta(days=14)


def in_season(season: Season):
    """Filter for the tournaments of this season's year. Needs Tournament in the query."""
    return Tournament.start_date.between(date(season.year, 1, 1), date(season.year, 12, 31))


def active_season(db: Session, league_id: uuid.UUID) -> Season | None:
    return db.query(Season).filter_by(league_id=league_id, is_active=True).first()


def active_year(db: Session, league_id: uuid.UUID) -> int:
    """The year the league's plan has to cover."""
    season = active_season(db, league_id)
    return season.year if season else date.today().year


def season_on_sale(db: Session) -> int | None:
    """The first year that still has a tournament to pick for. None until ESPN publishes one."""
    year = (
        db.query(sqlfunc.min(extract("year", Tournament.start_date)))
        .filter(
            Tournament.status == TournamentStatus.SCHEDULED.value,
            Tournament.start_date > date.today(),
        )
        .scalar()
    )
    return int(year) if year else None


def _tour_championship(db: Session, year: int) -> Tournament | None:
    return (
        db.query(Tournament)
        .filter(
            Tournament.name.ilike("%tour championship%"),
            extract("year", Tournament.start_date) == year,
        )
        .first()
    )


def year_is_over(db: Session, year: int) -> bool:
    """True once the Tour Championship, the last event that can count, has been played."""
    if date.today().year > year:
        return True
    last = _tour_championship(db, year)
    return last is not None and last.status == TournamentStatus.COMPLETED.value


def _results_are_final(db: Session, league: League, season: Season) -> bool:
    from app.services.scraper import _all_earnings_available

    last = _tour_championship(db, season.year)
    if date.today() >= (last.end_date if last else date(season.year, 12, 31)) + RESULTS_WAIT:
        return True

    schedule = (
        db.query(Tournament)
        .join(LeagueTournament, LeagueTournament.tournament_id == Tournament.id)
        .filter(LeagueTournament.league_id == league.id, in_season(season))
        .all()
    )
    if any(
        t.status != TournamentStatus.COMPLETED.value or not _all_earnings_available(db, str(t.id))
        for t in schedule
    ):
        return False
    if (
        db.query(Pick.id)
        .filter(
            Pick.season_id == season.id,
            Pick.tournament_id.in_([t.id for t in schedule]),
            Pick.points_earned.is_(None),
        )
        .first()
    ):
        return False

    config = db.query(PlayoffConfig).filter_by(season_id=season.id).first()
    if not config or config.playoff_size == 0:
        return True
    final = (
        db.query(PlayoffRound)
        .filter_by(playoff_config_id=config.id)
        .order_by(PlayoffRound.round_number.desc())
        .first()
    )
    return final is not None and final.status == "completed"


def close_if_over(db: Session, league: League, season: Season | None) -> bool:
    """
    Record who played and the penalty that applied, once the season's results are final.

    Returns True when the season is closed. Call it before changing members or the penalty,
    so the change can't reach a finished season. Doesn't commit.
    """
    if season is None:
        return False
    if season.completed_at is not None:
        return True
    if not year_is_over(db, season.year) or not _results_are_final(db, league, season):
        return False
    _close(db, league, season)
    return True


def _close(db: Session, league: League, season: Season) -> None:
    # Two requests can get here together; the second waits, then sees it is done.
    db.flush()
    db.refresh(season, with_for_update=True)
    if season.completed_at is not None:
        return
    members = (
        db.query(LeagueMember)
        .filter_by(league_id=league.id, status=LeagueMemberStatus.APPROVED.value)
        .all()
    )
    for m in members:
        db.add(
            SeasonMember(season_id=season.id, user_id=m.user_id, role=m.role, joined_at=m.joined_at)
        )
    season.no_pick_penalty = league.no_pick_penalty
    season.completed_at = datetime.now(UTC)
    season.standings_cache = None
    db.flush()
    log.info("Season closed: league=%s year=%d members=%d", league.id, season.year, len(members))


def season_members(db: Session, season: Season) -> list[LeagueMember] | list[SeasonMember]:
    """Who plays, or played, this season, with `.user` loaded."""
    if season.completed_at is not None:
        return (
            db.query(SeasonMember)
            .filter_by(season_id=season.id)
            .options(joinedload(SeasonMember.user))
            .all()
        )
    return (
        db.query(LeagueMember)
        .filter_by(league_id=season.league_id, status=LeagueMemberStatus.APPROVED.value)
        .options(joinedload(LeagueMember.user))
        .all()
    )


def require_another_manager(db: Session, league_id: uuid.UUID, user_id: uuid.UUID) -> None:
    """Refuse to leave members in a league that nobody can manage or renew."""
    others = (
        db.query(LeagueMember)
        .filter(
            LeagueMember.league_id == league_id,
            LeagueMember.user_id != user_id,
            LeagueMember.status == LeagueMemberStatus.APPROVED.value,
        )
        .all()
    )
    if others and not any(m.role == LeagueMemberRole.MANAGER.value for m in others):
        raise HTTPException(
            status_code=422,
            detail="You're the only manager. Make someone else a manager first.",
        )


def next_season_year(db: Session, season: Season) -> int | None:
    """The year this league could start next, or None when its schedule isn't out."""
    year = season_on_sale(db)
    return year if year is not None and year > season.year else None


# Same rules as suggestedMultiplier() in the frontend's utils.ts.
_MAJORS = ("masters tournament", "pga championship", "u.s. open", "the open championship")


def _suggested_multiplier(name: str) -> float:
    lower = name.lower().strip()
    if any(m in lower for m in _MAJORS) or lower == "the open":
        return 2.0
    if "players championship" in lower or "the players" in lower:
        return 1.5
    return 1.0


def _event_name(name: str) -> str:
    """The name without its sponsor, which changes between years."""
    return re.sub(r"\s+(pres\.|presented)\s+by\s+.+$", "", name.lower()).strip()


def start_season(db: Session, league: League, year: int) -> Season:
    """
    Start `year` for an existing league. The caller checks payment, and commits.

    Members and settings stay. Playoff settings and multipliers are copied from last season.
    The schedule is every tournament still to come, one a week.
    """
    # One start at a time per league: two managers can pay at the same moment.
    db.query(League).filter_by(id=league.id).with_for_update().first()
    existing = db.query(Season).filter_by(league_id=league.id, year=year).first()
    if existing:
        return existing

    old = active_season(db, league.id)
    old_multipliers: dict[str, float | None] = {}
    old_config = None
    if old:
        if old.year > year:
            raise ValueError(f"League {league.id} already played {old.year}; can't start {year}")
        if old.completed_at is None:
            _close(db, league, old)
        old.is_active = False
        rows = (
            db.query(Tournament.name, LeagueTournament.multiplier)
            .join(LeagueTournament, LeagueTournament.tournament_id == Tournament.id)
            .filter(LeagueTournament.league_id == league.id, in_season(old))
        )
        old_multipliers = {_event_name(name): multiplier for name, multiplier in rows}
        old_config = db.query(PlayoffConfig).filter_by(season_id=old.id).first()
        db.flush()  # Only one active season per league is allowed.

    season = Season(league_id=league.id, year=year, is_active=True)
    db.add(season)
    db.flush()

    upcoming = (
        db.query(Tournament)
        .filter(
            Tournament.status == TournamentStatus.SCHEDULED.value,
            Tournament.start_date > date.today(),
            in_season(season),
        )
        .all()
    )
    # Two events in one week: the one the league played last year, then the bigger purse.
    upcoming.sort(
        key=lambda t: (_event_name(t.name) not in old_multipliers, -(t.purse_usd or 0), t.name)
    )
    weeks: dict[tuple[int, int], Tournament] = {}
    for t in upcoming:
        weeks.setdefault(t.start_date.isocalendar()[:2], t)
    for t in weeks.values():
        name = _event_name(t.name)
        db.add(
            LeagueTournament(
                league_id=league.id,
                tournament_id=t.id,
                multiplier=old_multipliers.get(name, _suggested_multiplier(t.name)),
            )
        )

    if old_config and old_config.playoff_size > 0:
        db.add(
            PlayoffConfig(
                league_id=league.id,
                season_id=season.id,
                is_enabled=True,
                playoff_size=_playoff_size_that_fits(
                    old_config.playoff_size, len(season_members(db, season)), len(weeks)
                ),
                draft_style=old_config.draft_style,
                picks_per_round=old_config.picks_per_round,
            )
        )
    db.flush()
    log.info("Season started: league=%s year=%d tournaments=%d", league.id, year, len(weeks))
    return season


def _playoff_size_that_fits(size: int, members: int, tournaments: int) -> int:
    """The largest bracket up to `size` that has the members and the weeks. 0 turns it off."""
    rounds = {32: 4, 16: 4, 8: 3, 4: 2, 2: 1}
    # The next tournament can't be a playoff round, so one more is needed.
    return next((s for s, r in rounds.items() if s <= size and s <= members and r < tournaments), 0)
