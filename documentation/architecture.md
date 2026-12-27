# Platform Architecture

## System boundary

SENSE INTELLIGENCE is a software-only platform. It receives historical operational data through user entry and CSV/XLSX imports. It does not depend on sensors, PLC integrations, microcontrollers, or other dedicated physical hardware.

## High-level flow

```text
React + TypeScript client
        |
        | HTTPS / JSON
        v
FastAPI application
        |
        +--> Authentication and organization access
        +--> Data ingestion and validation
        +--> Analytics orchestration
                  |
                  +--> Anomaly detection
                  +--> Demand forecasting
                  +--> Optimization scenarios
                  +--> Evidence-based explanations
        |
        v
SQL database + versioned model artifacts
```

## Backend boundaries

- **API layer:** request validation, response contracts, and authorization dependencies.
- **Domain services:** ingestion, resource analytics, anomaly detection, forecasting, and optimization.
- **Persistence:** organization-scoped operational records, analysis runs, model metadata, and audit events.
- **ML layer:** training, temporal validation, inference, and model evaluation.
- **Explanation layer:** deterministic explanations grounded in recorded model outputs and data evidence.

## Implemented anomaly detection

The first anomaly pipeline uses scikit-learn Isolation Forest, evaluated independently for each facility/resource/unit group. It requires at least 30 measured observations per group and excludes simulated records. Features include log-transformed consumption, deviation from a centred rolling median, and cyclical hour-of-day/day-of-week terms. Each run persists model configuration, group counts, anomaly scores, robust deviation scores, and findings. Mixed measurement units are never combined. An anomaly is a review signal—not proof of a fault or its cause. The initial synchronous endpoint caps a run at 50,000 records; larger workloads should move to a background worker before production scale.

## Frontend design system

The visual language uses a dark spatial interface with restrained glassmorphism: translucent surfaces, subtle depth, layered navigation, fine borders, ambient lighting, and purposeful motion. Data visualization remains high-contrast and readable. Reduced-motion preferences are respected.

## Trust and safety principles

1. Every dataset has provenance: uploaded, user-entered, or simulated sample.
2. Every model run records the dataset/version and model configuration used.
3. Forecast evaluation uses time-aware splits to avoid future-data leakage.
4. Anomaly scores are not presented as causal proof.
5. Optimization outputs are scenarios for human review, not automatic operational commands.
6. Estimated savings are assumptions-based estimates, not guaranteed outcomes.
7. Organization-level authorization is enforced in backend queries, not only in the UI.
