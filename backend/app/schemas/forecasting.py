from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

ResourceType = Literal["electricity", "water", "fuel"]


class ForecastPoint(BaseModel):
    day: date
    predicted_consumption: float
    lower_bound: float | None = None
    upper_bound: float | None = None


class ForecastRunRead(BaseModel):
    id: str
    organization_id: str
    resource_type: ResourceType
    facility_id: str
    unit: str
    production_adjusted: bool = False
    production_unit: str | None = None
    data_scope: Literal["measured", "simulated"] = "measured"
    model_name: str
    model_version: str
    status: Literal["completed"]
    training_observations: int
    evaluation_observations: int
    metrics: dict[str, float | None]
    evaluation_method: str
    forecast_horizon_days: int
    forecast: list[ForecastPoint]
    limitations: list[str]
    created_at: datetime
