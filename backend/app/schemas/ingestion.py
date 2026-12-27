from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class ConsumptionRecordRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    facility_id: str
    department: str | None
    resource_type: Literal["electricity", "water", "fuel"]
    timestamp: datetime
    consumption_value: float
    unit: str
    production_volume: float | None
    production_unit: str | None
    source_record_id: str
    data_source: Literal["uploaded", "user_entered", "simulated"]


class RowIssue(BaseModel):
    row_number: int = Field(ge=1)
    field: str
    message: str


class ImportBatchRead(BaseModel):
    id: str
    organization_id: str
    original_filename: str
    data_source: str
    status: str
    total_rows: int
    accepted_rows: int
    rejected_rows: int
    created_at: datetime
    issues: list[RowIssue] = Field(default_factory=list)
