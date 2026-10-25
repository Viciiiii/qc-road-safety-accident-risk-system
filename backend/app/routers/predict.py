from datetime import datetime
from typing import Dict

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field, field_validator

from ..database import get_db
from ..ml.predictor import VEHICLE_FIELDS, InvalidInput, get_predictor
from ..priority import final_priority
from ..ranking import NoMonthlyData, corridor_likelihood

router = APIRouter(prefix="/api", tags=["predictions"])


class PredictRequest(BaseModel):
    incident_datetime: datetime
    weather: str
    collision_type: str
    accident_factor: str
    vehicles: Dict[str, int] = Field(default_factory=dict)
    # A model input: the corridor's crash history (2022-2023) is looked up in models/priority_street_history.json.
    corridor: str = Field(min_length=1, max_length=150)

    @field_validator("vehicles")
    @classmethod
    def check_vehicles(cls, v):
        for name, count in v.items():
            if name not in VEHICLE_FIELDS:
                raise ValueError(f"Unknown vehicle type: {name}")
            if not 0 <= count <= 50:
                raise ValueError(f"{name} count must be between 0 and 50")
        return v


def _predictor():
    try:
        return get_predictor()
    except Exception as exc:  # missing/incompatible model files
        raise HTTPException(503, f"Prediction models are unavailable: {exc}")


@router.get("/form-options")
def form_options():
    opts = _predictor().form_options
    return {**opts, "vehicle_fields": VEHICLE_FIELDS}


@router.post("/predict-incident")
def predict_incident(body: PredictRequest, db: Session = Depends(get_db)):
    """Each model's estimated impact (how serious), the corridor's likelihood (how often crashes happen there)
    and the resulting priority (app/priority.py). "label" is the priority."""
    try:
        out = _predictor().predict(
            when=body.incident_datetime,
            weather=body.weather,
            collision_type=body.collision_type,
            accident_factor=body.accident_factor,
            vehicles=body.vehicles,
            corridor=body.corridor,
        )
    except InvalidInput as exc:
        raise HTTPException(422, str(exc))
    try:
        likelihood = corridor_likelihood(db, body.corridor)
    except NoMonthlyData as exc:
        raise HTTPException(503, str(exc))
    for p in out["predictions"].values():
        p["impact"] = p["label"]
        p["priority"] = p["label"] = final_priority(likelihood["level"], p["impact"])
    out["likelihood"] = likelihood
    return out
