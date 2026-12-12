# Running FeedbackHub locally

Commands are written for Git Bash on Windows. PowerShell equivalents are noted where they differ.

## Option A: Docker (production-like)

```bash
cp .env.example .env        # then set POSTGRES_PASSWORD, ADMIN_API_KEY, IP_HASH_SALT
# ADMIN_API_KEY and IP_HASH_SALT must be random and at least 32 characters:
python -c "import secrets;print(secrets.token_urlsafe(48))"
docker compose up -d --build
docker compose logs -f backend
```

- App: http://localhost:3000
- API: http://localhost:8000 (health at /health). The backend runs with `ENVIRONMENT=production`:
  it refuses to start with placeholder or short secrets, and the OpenAPI docs are disabled.
- AI defaults: `OPENAI_MODEL=gpt-6-luna`, `OPENAI_REASONING_EFFORT=none`; leave `OPENAI_API_KEY`
  empty to turn AI off.
- The frontend's Content-Security-Policy allows API calls to `API_ORIGIN` (defaults to
  `VITE_API_URL`); set it if the API is served from another origin.
- Behind a reverse proxy, set `FORWARDED_ALLOW_IPS` to the proxy's IP (see `docker-compose.yml`).
- Migrations run automatically when the backend container starts (`alembic upgrade head`,
  retried until the DB is ready).
- Optional demo data: `docker compose exec backend python -m app.seed`
- Stop: `docker compose down` (add `-v` to also delete the database volume)

`VITE_API_URL` / `VITE_PUBLIC_BASE_URL` are baked into the frontend at build time. After changing
them, rebuild with `docker compose build frontend`.

## Option B: Docker with hot reload (development)

```bash
docker compose -f docker-compose.dev.yml up --build
```

- App (Vite dev server): http://localhost:5173, API: http://localhost:8000 (docs at /docs, `ENVIRONMENT=development`), Postgres: localhost:5432
- `backend/app` and `frontend/` are bind-mounted; file watching uses polling, so it works on
  Windows bind mounts.
- A root `.env` is optional for this file: dev defaults are used otherwise.
- After changing `frontend/package.json`, recreate the anonymous `node_modules` volume:
  `docker compose -f docker-compose.dev.yml up --build -V frontend`

## Option C: No Docker

You need Python 3.13 (3.11+ works), Node 24 and a PostgreSQL 16 server. The quickest way to get
the database is `docker compose -f docker-compose.dev.yml up -d db`.

### Backend

```bash
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements-dev.txt
cp ../.env.example .env              # the backend reads .env from its working directory
.venv/Scripts/python -m alembic upgrade head
.venv/Scripts/python -m app.seed     # optional demo form
.venv/Scripts/python -m uvicorn app.main:app --reload
```

In `backend/.env`, `DATABASE_URL` must point to `localhost:5432` with the right credentials, and
`CORS_ORIGINS` / `PUBLIC_BASE_URL` should be `http://localhost:5173` (the defaults when unset).
Set `ENVIRONMENT=development` to get the API docs at http://localhost:8000/docs.

PowerShell: use `.venv\Scripts\python` and `Copy-Item ..\.env.example .env`.

### Frontend

```bash
cd frontend
npm install
npm run dev                          # http://localhost:5173
```

Set `VITE_API_URL` / `VITE_PUBLIC_BASE_URL` in `frontend/.env.local` if you need non-default values.

## Checks (same as CI)

```bash
# Backend, from backend/
.venv/Scripts/python -m ruff check .
.venv/Scripts/python -m ruff format --check .
.venv/Scripts/python -m mypy app --ignore-missing-imports
env -u OPENAI_API_KEY .venv/Scripts/python -m pytest --cov=app --cov-fail-under=80
pipx run pip-audit -r requirements.txt

# Frontend, from frontend/
npm audit --omit=dev --audit-level=high
npm run lint
npm run type-check
npm test -- --run
npm run build

# Docker, from the repo root
docker compose config -q
docker compose -f docker-compose.dev.yml config -q
```

Tests need a reachable PostgreSQL. Set `TEST_DATABASE_URL` (for example
`postgresql+psycopg://ffg:ffg@localhost:5432/feedback_forms_test`) if the test suite uses it.
