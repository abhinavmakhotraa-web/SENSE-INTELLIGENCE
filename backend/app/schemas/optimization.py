from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class OptimizationScenarioRequest(BaseModel):
    facility_id: str = Field(min_length=1, max_length=100)
    resource_type: Literal["electricity", "water", "fuel"]
    start_date: date
    end_date: date
    target_reduction_pct: float = Field(gt=0, le=20)
    unit_cost: float | None = Field(default=None, ge=0)
    currency_code: str | None = Field(default=None, min_length=3, max_length=3)
    implementation_cost: float | None = Field(default=None, ge=0)

    @field_validator("currency_code")
    @classmethod
    def normalize_currency(cls, value: str | None) -> str | None:
        if value is None:
            return None
        normalized = value.upper()
        if not normalized.isalpha():
            raise ValueError("currency_code must contain three letters, such as INR or USD.")
        return normalized


class OptimizationScenarioRead(BaseModel):
    id: str
    organization_id: str
    facility_id: str
    resource_type: Literal["electricity", "water", "fuel"]
    start_date: date
    end_date: date
    unit: str
    baseline_consumption: float
    target_reduction_pct: float
    estimated_consumption_reduction: float
    estimated_remaining_consumption: float
    unit_cost: float | None
    currency_code: str | None
    estimated_cost_saving: float | None
    implementation_cost: float | None = None
    estimated_simple_roi_pct: float | None = None
    estimated_payback_days: float | None = None
    observed_days: int
    record_count: int
    status: Literal["scenario_only"]
    assumptions: list[str]
    created_at: datetime
