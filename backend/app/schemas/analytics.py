from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict

ResourceType = Literal["electricity", "water", "fuel"]

class ResourceSummary(BaseModel):
    resource_type: ResourceType
    unit: str
    total_consumption: float
    record_count: int

class DashboardSummary(BaseModel):
    record_count: int
    facility_count: int
    latest_record_at: datetime | None
    resources: list[ResourceSummary]
    data_status: Literal["ready", "empty"]

class TrendPoint(BaseModel):
    day: date
    total_consumption: float
    record_count: int

class ConsumptionTrend(BaseModel):
    resource_type: ResourceType
    unit: str
    start_date: date
    end_date: date
    points: list[TrendPoint]
