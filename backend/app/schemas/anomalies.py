from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict

class AnomalyFindingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    record_id: str
    facility_id: str
    resource_type: Literal["electricity", "water", "fuel"]
    unit: str
    observed_at: datetime
    observed_value: float
    rolling_median: float
    anomaly_score: float
    robust_z_score: float
    severity: Literal["low", "medium", "high"]
    explanation: str

class AnomalyRunRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    organization_id: str
    analysis_type: str
    model_name: str
    model_version: str
    status: str
    parameters: dict
    total_records: int
    groups_evaluated: int
    anomalies_found: int
    created_at: datetime
    findings: list[AnomalyFindingRead]
