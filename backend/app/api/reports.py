from __future__ import annotations

import base64
import csv
from datetime import date, datetime, time, timedelta, timezone
from io import StringIO
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import require_roles
from app.db.session import get_db
from app.models.consumption import ConsumptionRecord
from app.models.identity import OrganizationMembership, User
from app.services.email import EmailDeliveryError, send_transactional_email

router = APIRouter(prefix="/reports", tags=["report delivery"])
MAX_EMAIL_REPORT_ROWS = 10_000


class EmailReportRequest(BaseModel):
    recipient_user_id: str = Field(min_length=36, max_length=36)
    start_date: date | None = None
    end_date: date | None = None
    resource_type: Literal["electricity", "water", "fuel"] | None = None


@router.post("/email")
def email_measured_report(
    payload: EmailReportRequest,
    membership: OrganizationMembership = Depends(require_roles("owner", "admin", "analyst")),
    db: Session = Depends(get_db),
) -> dict:
    if payload.start_date and payload.end_date and payload.start_date > payload.end_date:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date.")
    if payload.start_date and payload.end_date and (payload.end_date - payload.start_date).days > 366:
        raise HTTPException(status_code=422, detail="Email report range cannot exceed 367 calendar days.")

    recipient = db.scalar(
        select(User).join(OrganizationMembership, OrganizationMembership.user_id == User.id)
        .where(
            OrganizationMembership.organization_id == membership.organization_id,
            OrganizationMembership.user_id == payload.recipient_user_id,
            User.is_active.is_(True),
        )
    )
    if recipient is None:
        raise HTTPException(status_code=404, detail="Report recipient must be an active member of this organization.")

    end_day = payload.end_date or datetime.now(timezone.utc).date()
    start_day = payload.start_date or end_day - timedelta(days=29)
    if start_day > end_day:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date.")
    if (end_day - start_day).days > 366:
        raise HTTPException(status_code=422, detail="Email report range cannot exceed 367 calendar days.")
    statement = select(ConsumptionRecord).where(
        ConsumptionRecord.organization_id == membership.organization_id,
        ConsumptionRecord.data_source.in_(["uploaded", "user_entered"]),
        ConsumptionRecord.timestamp >= datetime.combine(start_day, time.min, tzinfo=timezone.utc),
        ConsumptionRecord.timestamp < datetime.combine(end_day + timedelta(days=1), time.min, tzinfo=timezone.utc),
    )
    if payload.resource_type:
        statement = statement.where(ConsumptionRecord.resource_type == payload.resource_type)
    rows = list(db.scalars(statement.order_by(ConsumptionRecord.timestamp).limit(MAX_EMAIL_REPORT_ROWS + 1)).all())
    if not rows:
        raise HTTPException(status_code=422, detail="No measured records match the requested report period.")
    if len(rows) > MAX_EMAIL_REPORT_ROWS:
        raise HTTPException(status_code=413, detail=f"Email reports are limited to {MAX_EMAIL_REPORT_ROWS:,} measured rows.")

    buffer = StringIO()
    writer = csv.writer(buffer)
    writer.writerow([
        "record_id", "facility_id", "department", "resource_type", "timestamp",
        "consumption_value", "consumption_unit", "production_volume", "production_unit",
        "source_record_id", "data_source",
    ])
    for row in rows:
        writer.writerow([
            row.id, row.facility_id, row.department or "", row.resource_type,
            row.timestamp.isoformat(), row.consumption_value, row.unit,
            row.production_volume if row.production_volume is not None else "",
            row.production_unit or "", row.source_record_id, row.data_source,
        ])
    csv_bytes = buffer.getvalue().encode("utf-8-sig")
    encoded = base64.b64encode(csv_bytes).decode("ascii")
    resource_label = payload.resource_type or "all-resources"
    filename = f"sense-intelligence-{resource_label}-{start_day.isoformat()}-{end_day.isoformat()}.csv"

    try:
        send_transactional_email(
            recipient=recipient.email,
            subject=f"SENSE INTELLIGENCE measured resource report ({start_day.isoformat()} to {end_day.isoformat()})",
            html_content=(
                "<div style='font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#18211c'>"
                "<h2>Your SENSE INTELLIGENCE report is ready</h2>"
                f"<p>Attached are {len(rows):,} measured records from {start_day.isoformat()} to {end_day.isoformat()}.</p>"
                "<p>Only uploaded and user-entered records are included. Simulated data is excluded.</p></div>"
            ),
            text_content=(
                f"Attached are {len(rows):,} measured records from {start_day.isoformat()} to {end_day.isoformat()}. "
                "Only uploaded and user-entered records are included. Simulated data is excluded."
            ),
            attachments=[{"name": filename, "content": encoded}],
        )
    except EmailDeliveryError as exc:
        raise HTTPException(status_code=503, detail="Email delivery is unavailable. Check the configured Brevo sender and API credentials.") from exc

    return {
        "sent": True,
        "recipient": recipient.email,
        "record_count": len(rows),
        "start_date": start_day.isoformat(),
        "end_date": end_day.isoformat(),
        "data_scope": "measured records only",
        "limitations": [
            "Only uploaded and user-entered records are included; simulated records are excluded.",
            "The report is a CSV export, not an audited financial or regulatory statement.",
        ],
    }
