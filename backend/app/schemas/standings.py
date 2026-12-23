"""Standings schemas."""

import uuid

from pydantic import BaseModel


class StandingsLastResult(BaseModel):
    tournament_name: str
    golfer_name: str | None  # None when the member made no pick
    points: float  # The league's no_pick_penalty when there was no pick


class StandingsRow(BaseModel):
    rank: int
    is_tied: bool  # True when two or more players share this rank (e.g. T2)
    user_id: uuid.UUID
    display_name: str
    total_points: float
    pick_count: int
    missed_count: int
    # Latest fully scored regular-season tournament. Null before the first one,
    # and for standings cached before this field existed.
    last_result: StandingsLastResult | None = None


class StandingsResponse(BaseModel):
    league_id: uuid.UUID
    season_year: int
    rows: list[StandingsRow]
    # Names of completed tournaments whose picks have not been scored yet
    # (ESPN earnings still being published). Empty list when all scoring is current.
    scoring_pending_tournaments: list[str] = []
