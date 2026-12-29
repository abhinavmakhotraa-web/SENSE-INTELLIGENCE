# SENSE INTELLIGENCE

**AI-powered industrial resource intelligence and optimization platform.**

SENSE INTELLIGENCE helps industrial teams understand, anticipate, and reduce electricity, water, and fuel consumption. It combines historical operational data, explainable machine-learning analysis, forecasting, and transparent resource-efficiency scenarios in one software platform.

## Product principles

- **Software-only:** no sensors, microcontrollers, or dedicated hardware are required.
- **Data-grounded:** uploaded historical CSV/Excel data and clearly identified sample datasets are supported.
- **Explainable:** anomaly findings and recommendations include the evidence and method behind them.
- **Measured:** forecasting and detection models are evaluated on held-out data; metrics are shown with context.
- **Operationally safe:** optimization produces reviewable scenarios, not automatic changes to industrial equipment.
- **Privacy-aware:** organization-scoped data access and role-based permissions are part of the architecture.

## Core capabilities

1. Resource consumption intelligence for electricity, water, and fuel.
2. Department and facility-level analysis.
3. ML-based anomaly detection with severity and evidence, using persisted Isolation Forest analysis runs.
4. Resource demand forecasting with configurable horizons and chronological holdout evaluation.
5. Transparent what-if optimization scenarios based on measured baselines and user-entered assumptions.
6. Explanations, audit history, and exportable reports.

## Technology

| Layer | Technology |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, CSS motion system, Recharts |
| Backend | Python, FastAPI, Pydantic, SQLAlchemy |
| Data | Pandas, NumPy, SQLite for local development; PostgreSQL for deployment |
| Machine learning | scikit-learn; additional models only when validation justifies them |
| Optimization | SciPy |
| Quality | Pytest, Vitest, React Testing Library |

## Repository layout

```
backend/       FastAPI application and intelligence services
frontend/      React application and spatial glass design system
datasets/      documented sample data and dataset templates
documentation/ architecture, data contracts, and model notes
scripts/       development and maintenance scripts
```

## Local development

### Backend

Use a stable Python 3.12 environment.

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn app.main:app --reload
```

Apply database migrations before using persistent data endpoints:

```powershell
alembic upgrade head
```

Copy `.env.example` to `.env`. The development configuration includes a local JWT secret; replace it with a unique secret before deployment.

API health endpoint: `http://127.0.0.1:8000/api/v1/health`
Authentication endpoints: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, and `GET /api/v1/auth/me`.

Consumption import: `POST /api/v1/imports/consumption` (multipart field: `file`). Consumption read/export: `GET /api/v1/imports/consumption` (optional `facility_id`, `resource_type`, `start_date`, `end_date`, `limit`, `offset`). Import and read requests require an access token in `Authorization: Bearer <token>` and the selected organization ID in `X-Organization-ID`.

Registration creates a workspace owner in development. Roles are enforced for data import (owner, admin, analyst); all authenticated organization members can read that organization's records. The backend checks membership on every organization-scoped request. Public registration is enabled by deployment configuration. Authentication includes database-backed email rate limits and password recovery endpoints. Password recovery email requires a Brevo API key and a verified sender identity. Production startup rejects the development JWT secret and SQLite database.

### Frontend

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```

Set `VITE_API_BASE_URL` in `frontend/.env` to the backend API base URL. The frontend uses authenticated APIs for workspace totals, daily consumption trends, CSV/Excel imports, anomaly-analysis runs, demand forecasts, measured-baseline optimization scenarios, and organization-scoped CSV exports. Forecasting is available at `POST /api/v1/analytics/forecast/run` with `facility_id`, `resource_type`, and `horizon_days` query parameters; retrieve a saved result with `GET /api/v1/analytics/forecast/{run_id}`. The current forecasting model requires at least 45 consecutive daily observations, evaluates on a chronological holdout, and records MAE, RMSE, and R² with each analysis run. Production-adjusted mode forecasts resource intensity per production unit when complete production volumes are present. Simulated forecasting requires an explicit opt-in and is labelled as non-operational sample output. Gemini advisor calls require `GEMINI_API_KEY`; otherwise the deterministic evidence-based fallback remains available. Brevo password recovery requires `BREVO_API_KEY`, a verified `EMAIL_FROM` sender, and the correct `FRONTEND_URL`.

Frontend: `http://localhost:5173`


### Local container stack

The repository includes a Docker Compose stack with PostgreSQL, FastAPI, and the React frontend. For local integration testing:

```powershell
Copy-Item .env.docker.example .env
# Edit .env and set unique URL-safe POSTGRES_PASSWORD and JWT_SECRET_KEY values.
docker compose up --build -d
docker compose ps
```

Open the frontend at `http://localhost:8080` and the API docs at `http://localhost:8000/docs`. This stack runs in development mode and must not be exposed publicly. See [container development notes](documentation/container-development.md) for reset and deployment security requirements.

## Import template

A blank CSV with the required column headers is available at `datasets/operational_data_template.csv`. Fill it with actual measured observations and set `organization_id` to the UUID returned by workspace registration. Do not import placeholder or invented values as operational measurements.

## Data integrity

Any generated sample data must be visibly identified as sample/simulated. Production analytics must be derived from the organization's persisted data. No simulated result may be presented as a measured industrial saving or a validated model outcome.

## Development status

The project is being developed in milestones on the `develop` branch. Each capability will be implemented with tests and documented assumptions before being treated as complete.
