"""add season_members, seasons.completed_at and seasons.no_pick_penalty

Revision ID: x0y2z4a6b8c0
Revises: w9x1y3z5a7b9
Create Date: 2026-12-23
"""

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision = "x0y2z4a6b8c0"
down_revision = "w9x1y3z5a7b9"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("seasons", sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("seasons", sa.Column("no_pick_penalty", sa.Integer(), nullable=True))
    op.create_table(
        "season_members",
        sa.Column("season_id", sa.Integer(), sa.ForeignKey("seasons.id"), primary_key=True),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id"),
            primary_key=True,
        ),
        sa.Column("role", sa.String(20), nullable=False),
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_season_members_user_id", "season_members", ["user_id"])


def downgrade() -> None:
    op.drop_table("season_members")
    op.drop_column("seasons", "no_pick_penalty")
    op.drop_column("seasons", "completed_at")
