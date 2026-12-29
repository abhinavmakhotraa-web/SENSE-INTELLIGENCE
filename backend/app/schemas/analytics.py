from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

ResourceType = Literal["electricity", "water", "fuel"]


class ResourceSummary(BaseModel):
    resource_type: ResourceType
    unit: str
    total_consumption: float
    record_count: int
    data_scope: Literal["measured", "simulated"] = "measured"


class DashboardSummary(BaseModel):
    record_count: int
    measured_record_count: int
    simulated_record_count: int
    facility_count: int
    measured_facility_count: int
    simulated_facility_count: int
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


class ResourceIntensityItem(BaseModel):
    facility_id: str
    department: str | None
    resource_type: ResourceType
    consumption_unit: str
    production_unit: str
    total_consumption: float
    total_production: float
    consumption_per_production_unit: float
    record_count: int
    production_record_count: int


class ResourceIntensityReport(BaseModel):
    start_date: date
    end_date: date
    measured_records_only: Literal[True] = True
    excluded_records_without_production: int
    items: list[ResourceIntensityItem]
