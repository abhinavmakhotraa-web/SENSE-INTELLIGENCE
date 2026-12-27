# SENSE INTELLIGENCE

**AI-powered industrial resource intelligence and optimization platform.**

SENSE INTELLIGENCE helps industrial teams understand, anticipate, and reduce electricity, water, and fuel consumption. It combines historical operational data, explainable machine-learning analysis, forecasting, and constraint-aware optimization in one software platform.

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
3. ML-based anomaly detection with severity and evidence.
4. Resource demand forecasting with configurable horizons.
5. Constraint-aware optimization and estimated savings scenarios.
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

Copy `.env.example` to `.env` and set a long random `INGESTION_API_KEY`. Keep this key on the server; never put it in frontend code.

API health endpoint: `http://127.0.0.1:8000/api/v1/health`
Import endpoint: `POST /api/v1/imports/consumption` (multipart field: `file`; headers: `X-Ingestion-Key`, `X-Organization-ID`)
Read endpoint: `GET /api/v1/imports/consumption` (same headers; optional `facility_id`, `resource_type`, `limit`, `offset` query parameters)

The initial ingestion credential is a server-to-server development gate, not a substitute for end-user authentication or production tenant membership checks. Production deployment must enable the planned identity, role-based access, and organization-membership layer before exposing tenant data to end users.

### Frontend

```powershell
cd frontend
npm install
npm run dev
```

Frontend: `http://localhost:5173`

## Data integrity

Any generated sample data must be visibly identified as sample/simulated. Production analytics must be derived from the organization's persisted data. No simulated result may be presented as a measured industrial saving or a validated model outcome.

## Development status

The project is being developed in milestones on the `develop` branch. Each capability will be implemented with tests and documented assumptions before being treated as complete.
