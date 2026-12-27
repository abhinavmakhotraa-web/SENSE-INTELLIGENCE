"""Create import batches and normalized consumption records."""
from alembic import op
import sqlalchemy as sa

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "import_batches",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("organization_id", sa.String(length=100), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("data_source", sa.String(length=30), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("total_rows", sa.Integer(), nullable=False),
        sa.Column("accepted_rows", sa.Integer(), nullable=False),
        sa.Column("rejected_rows", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_import_batches_organization_id", "import_batches", ["organization_id"])
    op.create_table(
        "consumption_records",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("import_batch_id", sa.String(length=36), sa.ForeignKey("import_batches.id", ondelete="CASCADE"), nullable=False),
        sa.Column("organization_id", sa.String(length=100), nullable=False),
        sa.Column("facility_id", sa.String(length=100), nullable=False),
        sa.Column("department", sa.String(length=120), nullable=True),
        sa.Column("resource_type", sa.String(length=30), nullable=False),
        sa.Column("timestamp", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumption_value", sa.Float(), nullable=False),
        sa.Column("unit", sa.String(length=30), nullable=False),
        sa.Column("production_volume", sa.Float(), nullable=True),
        sa.Column("production_unit", sa.String(length=30), nullable=True),
        sa.Column("source_record_id", sa.String(length=160), nullable=False),
        sa.Column("data_source", sa.String(length=30), nullable=False),
        sa.Column("imported_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("organization_id", "source_record_id", name="uq_org_source_record"),
    )
    op.create_index("ix_consumption_records_organization_id", "consumption_records", ["organization_id"])
    op.create_index("ix_consumption_org_timestamp", "consumption_records", ["organization_id", "timestamp"])
    op.create_index("ix_consumption_org_resource", "consumption_records", ["organization_id", "resource_type"])


def downgrade() -> None:
    op.drop_index("ix_consumption_org_resource", table_name="consumption_records")
    op.drop_index("ix_consumption_org_timestamp", table_name="consumption_records")
    op.drop_index("ix_consumption_records_organization_id", table_name="consumption_records")
    op.drop_table("consumption_records")
    op.drop_index("ix_import_batches_organization_id", table_name="import_batches")
    op.drop_table("import_batches")
