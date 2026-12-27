"""Persist anomaly analysis runs and findings."""
from alembic import op
import sqlalchemy as sa

revision = "0003_anomalies"
down_revision = "0002_identity"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "analysis_runs",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("organization_id", sa.String(length=36), nullable=False),
        sa.Column("analysis_type", sa.String(length=40), nullable=False),
        sa.Column("model_name", sa.String(length=100), nullable=False),
        sa.Column("model_version", sa.String(length=40), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("parameters", sa.JSON(), nullable=False),
        sa.Column("total_records", sa.Integer(), nullable=False),
        sa.Column("groups_evaluated", sa.Integer(), nullable=False),
        sa.Column("anomalies_found", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_analysis_runs_organization_id", "analysis_runs", ["organization_id"])
    op.create_index("ix_analysis_runs_org_created", "analysis_runs", ["organization_id", "created_at"])
    op.create_table(
        "anomaly_findings",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("analysis_run_id", sa.String(length=36), sa.ForeignKey("analysis_runs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("record_id", sa.String(length=36), sa.ForeignKey("consumption_records.id", ondelete="CASCADE"), nullable=False),
        sa.Column("facility_id", sa.String(length=100), nullable=False),
        sa.Column("resource_type", sa.String(length=30), nullable=False),
        sa.Column("unit", sa.String(length=30), nullable=False),
        sa.Column("observed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("observed_value", sa.Float(), nullable=False),
        sa.Column("rolling_median", sa.Float(), nullable=False),
        sa.Column("anomaly_score", sa.Float(), nullable=False),
        sa.Column("robust_z_score", sa.Float(), nullable=False),
        sa.Column("severity", sa.String(length=20), nullable=False),
        sa.Column("explanation", sa.String(length=1000), nullable=False),
    )
    op.create_index("ix_anomaly_findings_run_severity", "anomaly_findings", ["analysis_run_id", "severity"])
    op.create_index("ix_anomaly_findings_record", "anomaly_findings", ["record_id"])


def downgrade() -> None:
    op.drop_index("ix_anomaly_findings_record", table_name="anomaly_findings")
    op.drop_index("ix_anomaly_findings_run_severity", table_name="anomaly_findings")
    op.drop_table("anomaly_findings")
    op.drop_index("ix_analysis_runs_org_created", table_name="analysis_runs")
    op.drop_index("ix_analysis_runs_organization_id", table_name="analysis_runs")
    op.drop_table("analysis_runs")
