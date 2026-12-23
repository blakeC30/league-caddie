"""
Season model.

A Season represents a single competitive year within a league. Each league
runs one season per calendar year. Picks and standings are scoped to a season
— points don't carry over from one year to the next.

The UniqueConstraint ensures a league can't accidentally have two active
seasons for the same year.
"""

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base

if TYPE_CHECKING:
    from app.models.league import League
    from app.models.pick import Pick
    from app.models.pick_reminder import PickReminder
    from app.models.user import User


class Season(Base):
    __tablename__ = "seasons"
    __table_args__ = (
        # Each league can only have one season per year.
        UniqueConstraint("league_id", "year", name="uq_league_season_year"),
        # Each league can only have one active season at a time.
        # Partial unique index — only applies to rows where is_active = TRUE.
        Index(
            "uq_league_one_active_season",
            "league_id",
            unique=True,
            postgresql_where=text("is_active = true"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    league_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("leagues.id"), nullable=False)

    # Calendar year, e.g. 2025.
    year: Mapped[int] = mapped_column(Integer, nullable=False)

    # Only one season should be active at a time per league.
    # Inactive seasons are historical — useful for viewing past standings.
    is_active: Mapped[bool] = mapped_column(
        Boolean,
        default=True,
        server_default="true",
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    # Cached standings — avoids recomputing O(N×M) on every page load.
    # Invalidated (set to NULL) when picks, members, or scores change.
    standings_cache: Mapped[list | None] = mapped_column(JSON, nullable=True)
    standings_cached_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    # Set when the results are final. From then on the season uses its own members
    # (SeasonMember) and penalty, so later changes to the league can't alter it.
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    no_pick_penalty: Mapped[int | None] = mapped_column(Integer, nullable=True)

    # --- Relationships ---
    league: Mapped["League"] = relationship(back_populates="seasons")
    picks: Mapped[list["Pick"]] = relationship(back_populates="season")
    pick_reminders: Mapped[list["PickReminder"]] = relationship(
        back_populates="season", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:
        return f"<Season league={self.league_id} year={self.year} active={self.is_active}>"


class SeasonMember(Base):
    """
    Who played a finished season. Written once, when the season closes.

    LeagueMember is who is in the league now. Someone can play one year and not the next.
    """

    __tablename__ = "season_members"

    season_id: Mapped[int] = mapped_column(ForeignKey("seasons.id"), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"), primary_key=True, index=True)
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    joined_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    season: Mapped["Season"] = relationship()
    user: Mapped["User"] = relationship()
