import secrets

from fastapi import APIRouter, Depends, File, Header, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import get_db
from app.models.consumption import ImportBatch
from app.schemas.ingestion import ImportBatchRead, RowIssue
from app.services.ingestion import ImportValidationError, import_consumption_file

router = APIRouter(prefix="/imports", tags=["data ingestion"])
MAX_UPLOAD_BYTES = 15 * 1024 * 1024


def require_ingestion_key(x_ingestion_key: str | None = Header(default=None)) -> None:
    expected = settings.ingestion_api_key
    if not expected:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Data ingestion is not configured. Set INGESTION_API_KEY before enabling imports.")
    if not x_ingestion_key or not secrets.compare_digest(x_ingestion_key, expected):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid ingestion credentials.")


@router.post("/consumption", response_model=ImportBatchRead, status_code=status.HTTP_201_CREATED)
async def upload_consumption_file(
    file: UploadFile = File(...),
    organization_id: str = Header(alias="X-Organization-ID", min_length=2, max_length=100),
    _: None = Depends(require_ingestion_key),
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
        batch, issues = import_consumption_file(db, filename=filename, content=content, organization_id=organization_id)
    except ImportValidationError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return ImportBatchRead(
        id=batch.id,
        organization_id=batch.organization_id,
        original_filename=batch.original_filename,
        data_source=batch.data_source,
        status=batch.status,
        total_rows=batch.total_rows,
        accepted_rows=batch.accepted_rows,
        rejected_rows=batch.rejected_rows,
        created_at=batch.created_at,
        issues=issues,
    )


@router.get("/{batch_id}", response_model=ImportBatchRead)
def get_import_batch(
    batch_id: str,
    organization_id: str = Header(alias="X-Organization-ID", min_length=2, max_length=100),
    _: None = Depends(require_ingestion_key),
    db: Session = Depends(get_db),
):
    batch = db.query(ImportBatch).filter(
        ImportBatch.id == batch_id,
        ImportBatch.organization_id == organization_id,
    ).first()
    if batch is None:
        raise HTTPException(status_code=404, detail="Import batch not found.")
    return ImportBatchRead(
        id=batch.id,
        organization_id=batch.organization_id,
        original_filename=batch.original_filename,
        data_source=batch.data_source,
        status=batch.status,
        total_rows=batch.total_rows,
        accepted_rows=batch.accepted_rows,
        rejected_rows=batch.rejected_rows,
        created_at=batch.created_at,
        issues=[],
    )
