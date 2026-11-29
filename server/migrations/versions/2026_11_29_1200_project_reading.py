"""Add per-reader reading records of a project's papers."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "project_reading_01"
down_revision = "research_core_01"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "project_paper_reading",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("project_id", sa.UUID(), sa.ForeignKey("project.id", ondelete="CASCADE"), nullable=False),
        sa.Column("paper_id", sa.UUID(), sa.ForeignKey("papers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("record", JSONB(), nullable=False),
        sa.Column("revision", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("project_id", "paper_id", "user_id", name="uq_project_paper_reading"),
        sa.CheckConstraint("status IN ('reading','read') AND revision > 0", name="ck_project_paper_reading"),
    )
    op.create_index("ix_project_paper_reading_project_id", "project_paper_reading", ["project_id"])


def downgrade():
    # Disposable migration tests only. Application rollback must retain reading records.
    op.drop_index("ix_project_paper_reading_project_id", table_name="project_paper_reading")
    op.drop_table("project_paper_reading")
