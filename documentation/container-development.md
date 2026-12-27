# Local Container Stack

The root Docker Compose stack runs the API, PostgreSQL, and production-built React static files together for local integration testing. It is a local development stack, not a production deployment recipe.

## Start

From the repository root in PowerShell:

```powershell
Copy-Item .env.docker.example .env
```

Edit `.env` and replace both values with unique, URL-safe secrets. Then run:

```powershell
docker compose up --build -d
docker compose ps
```

The services are exposed at:
- Web application: `http://localhost:8080`
- API: `http://localhost:8000`
- API documentation: `http://localhost:8000/docs`

The API container applies Alembic migrations before starting. PostgreSQL data is stored in the named `sense_postgres_data` volume.

## Stop and reset

```powershell
docker compose down
```

To remove the local database volume as well (this permanently deletes its contents):

```powershell
docker compose down -v
```

## Deployment warning

The Compose environment deliberately uses `ENVIRONMENT=development` so a local workspace can be created. Do not expose this stack to the public internet. Production requires email verification and account recovery, abuse/rate controls, production secrets, HTTPS termination, monitoring, backups, and an explicit production registration/invitation workflow. The application blocks public registration in production until these controls exist.
