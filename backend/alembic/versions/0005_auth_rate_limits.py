"""Add persistent authentication rate-limit buckets."""
from alembic import op
import sqlalchemy as sa

revision = "0005_auth_rate_limits"
down_revision = "0004_email_verification"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "auth_rate_limit_buckets",
        sa.Column("bucket_key", sa.String(length=64), primary_key=True),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("request_count", sa.Integer(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_table("auth_rate_limit_buckets")
