"""Add per-reader reading guides: a model-written version of a paper's six reading questions."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "project_reading_02"
down_revision = "project_reading_01"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "project_paper_guide",
        sa.Column("id", sa.UUID(), primary_key=True),
        sa.Column("project_id", sa.UUID(), sa.ForeignKey("project.id", ondelete="CASCADE"), nullable=False),
        sa.Column("paper_id", sa.UUID(), sa.ForeignKey("papers.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.UUID(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("question_sha256", sa.String(64), nullable=False),
        sa.Column("guide", JSONB(), nullable=False),
        sa.Column("model", sa.String(200), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("project_id", "paper_id", "user_id", name="uq_project_paper_guide"),
    )
    op.create_index("ix_project_paper_guide_project_id", "project_paper_guide", ["project_id"])


def downgrade():
    # Disposable migration tests only. A guide can be written again; nothing the reader wrote is in it.
    op.drop_index("ix_project_paper_guide_project_id", table_name="project_paper_guide")
    op.drop_table("project_paper_guide")
