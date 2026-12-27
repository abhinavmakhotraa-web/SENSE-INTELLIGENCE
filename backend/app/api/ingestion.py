from datetime import date, datetime, time, timedelta, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.session import get_db
from app.models.consumption import ConsumptionRecord, ImportBatch
from app.models.identity import OrganizationMembership
from app.schemas.ingestion import ConsumptionRecordRead, ImportBatchRead
from app.services.ingestion import ImportValidationError, import_consumption_file

router = APIRouter(prefix="/imports", tags=["data ingestion"])
MAX_UPLOAD_BYTES = 15 * 1024 * 1024


@router.post("/consumption", response_model=ImportBatchRead, status_code=status.HTTP_201_CREATED)
async def upload_consumption_file(
    file: UploadFile = File(...),
    membership: OrganizationMembership = Depends(require_roles("owner", "admin", "analyst")),
    db: Session = Depends(get_db),
):
    filename = file.filename or ""
    if not filename.lower().endswith((".csv", ".xlsx", ".xlsm")):
        raise HTTPException(status_code=415, detail="Upload a CSV or Excel workbook (.xlsx/.xlsm).")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded file is empty.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Maximum upload size is 15 MB.")
    try:
        batch, issues = import_consumption_file(db, filename=filename, content=content, organization_id=membership.organization_id)
    except ImportValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return ImportBatchRead(
        id=batch.id, organization_id=batch.organization_id, original_filename=batch.original_filename,
        data_source=batch.data_source, status=batch.status, total_rows=batch.total_rows,
        accepted_rows=batch.accepted_rows, rejected_rows=batch.rejected_rows,
        created_at=batch.created_at, issues=issues,
    )


@router.get("/consumption", response_model=list[ConsumptionRecordRead])
def list_consumption_records(
    membership: OrganizationMembership = Depends(get_current_membership),
    facility_id: str | None = Query(default=None, max_length=100),
    resource_type: str | None = Query(default=None, pattern="^(electricity|water|fuel)$"),
    start_date: date | None = None,
    end_date: date | None = None,
    limit: int = Query(default=100, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    statement = select(ConsumptionRecord).where(ConsumptionRecord.organization_id == membership.organization_id)
    if facility_id:
        statement = statement.where(ConsumptionRecord.facility_id == facility_id)
    if resource_type:
        statement = statement.where(ConsumptionRecord.resource_type == resource_type)
    if start_date and end_date and start_date > end_date:
        raise HTTPException(status_code=422, detail="start_date must be on or before end_date.")
    if start_date and end_date and (end_date - start_date).days > 366:
        raise HTTPException(status_code=422, detail="Date range cannot exceed 367 calendar days.")
    if start_date:
        statement = statement.where(ConsumptionRecord.timestamp >= datetime.combine(start_date, time.min, tzinfo=timezone.utc))
    if end_date:
        statement = statement.where(ConsumptionRecord.timestamp < datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=timezone.utc))
    statement = statement.order_by(ConsumptionRecord.timestamp.desc()).offset(offset).limit(limit)
    return list(db.scalars(statement).all())


@router.get("/{batch_id}", response_model=ImportBatchRead)
def get_import_batch(
    batch_id: str,
    membership: OrganizationMembership = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    batch = db.scalar(select(ImportBatch).where(
        ImportBatch.id == batch_id,
        ImportBatch.organization_id == membership.organization_id,
    ))
    if batch is None:
        raise HTTPException(status_code=404, detail="Import batch not found.")
    return ImportBatchRead(
        id=batch.id, organization_id=batch.organization_id, original_filename=batch.original_filename,
        data_source=batch.data_source, status=batch.status, total_rows=batch.total_rows,
        accepted_rows=batch.accepted_rows, rejected_rows=batch.rejected_rows,
        created_at=batch.created_at, issues=[],
    )
