# FeedbackHub

Customer feedback forms for small businesses, restaurants, startups and service providers.
Build a form, share it with a link or QR code, collect answers, and see charted results with
optional AI sentiment analysis. There are no user accounts.

## Features

- **Form builder** with templates (customer review, restaurant, service, event, or blank) and six
  question types: short text, long text, multiple choice, checkboxes, 1-5 rating and yes/no.
- **Sharing**: a public link plus a QR code you can download (PNG/SVG) or print.
- **Mobile-first public form**, accessible (keyboard and screen reader friendly), with a honeypot
  and rate limits against spam.
- **AI sentiment** for written answers (positive / neutral / negative) and an AI theme summary,
  using OpenAI. Optional: leave the key empty to turn it off.
- **Insights**: response trends, rating summaries, choice charts, sentiment over time, CSV export.
- **Admin panel** (admin API key): platform stats, search all forms, close/lock, unlock or delete.

## Access model: keep your manage link

Nobody signs up. When you create a form you get two links:

- the **public link** (`/f/{slug}`) for respondents, and
- the secret **manage link** (`/manage/{id}#token=...`) for you.

The manage link is the only way to edit the form and read its responses. It is saved in "My forms"
in the browser where you opened it, but if you clear your browser data or switch devices you need
the link again. **Store it somewhere safe** (a password manager is ideal). The token is in the URL
fragment (`#token=`), so browsers never send it to servers or in referrers; the app removes it from
the address bar as soon as the page loads and only saves it after the server accepts it.

## Quick start

### Docker (production-like)

```bash
cp .env.example .env
# Generate strong secrets (at least 32 characters) for ADMIN_API_KEY and IP_HASH_SALT, and set POSTGRES_PASSWORD:
python -c "import secrets;print(secrets.token_urlsafe(48))"
docker compose up -d --build
```

App: http://localhost:3000, API: http://localhost:8000. The compose file runs the backend with
`ENVIRONMENT=production`, which refuses to start with placeholder or short secrets and disables the
API docs.

### Development (hot reload)

```bash
docker compose -f docker-compose.dev.yml up --build
```

App: http://localhost:5173, API: http://localhost:8000 (docs at `/docs`). A `.env` is optional;
dev defaults are used. For running without Docker, see [docs/RUNNING.md](docs/RUNNING.md).

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `ENVIRONMENT` | `development` (`production` in `docker-compose.yml`) | `development`, `test` or `production`. Production requires strong secrets and disables API docs. |
| `DATABASE_URL` | set by compose | PostgreSQL URL (`postgresql+psycopg://...`). |
| `ADMIN_API_KEY` | none (required) | Admin panel key (`X-Admin-Key`). Random, at least 32 characters in production. |
| `IP_HASH_SALT` | none (required) | Secret salt for the one-way hash of respondent IPs. Random, at least 32 characters in production. |
| `OPENAI_API_KEY` | empty | OpenAI key. Empty turns all AI features off. |
| `OPENAI_MODEL` | `gpt-6-luna` | Model for sentiment and summaries. |
| `OPENAI_REASONING_EFFORT` | `none` | Reasoning effort sent to the model (`none` is fastest and cheapest). |
| `SENTIMENT_ENABLED` | `true` | Set to `false` to skip sentiment even with a key. |
| `CORS_ORIGINS` | `http://localhost:3000` (dev: `:5173`) | Comma-separated browser origins allowed to call the API. |
| `PUBLIC_BASE_URL` | `http://localhost:3000` (dev: `:5173`) | Frontend URL used to build share and manage links. |
| `FORWARDED_ALLOW_IPS` | unset | IPs of a trusted reverse proxy, so the client IP is read from `X-Forwarded-For`. Leave unset without a proxy. |
| `LOG_LEVEL` | `INFO` | `DEBUG`, `INFO`, `WARNING` or `ERROR`. |
| `VITE_API_URL` | `http://localhost:8000` | API URL the browser uses (baked in at frontend build time). |
| `VITE_PUBLIC_BASE_URL` | `http://localhost:3000` | Public frontend URL shown in the UI (build time). |
| `API_ORIGIN` | `VITE_API_URL` | API origin allowed by the frontend's Content-Security-Policy (`connect-src`). |

## AI and privacy

- **What is sent to OpenAI**: only the text of written answers and the question labels. No IP
  addresses, browser data or form owner details.
- Per [OpenAI's API data documentation](https://developers.openai.com/api/docs/guides/your-data),
  API data is not used for training by default, and abuse-monitoring logs are kept for up to 30 days.
- **Turning AI off**: leave `OPENAI_API_KEY` empty (or set `SENTIMENT_ENABLED=false`). Answers are
  then shown as "not analysed" and everything else still works.
- **Cost**: about $0.02 per 1,000 answers with `gpt-6-luna` at reasoning effort `none` (estimate as
  of December 2026).
- Respondents see a short notice on every public form: their answers go to the form owner, a
  one-way IP hash and browser type are stored against abuse, and written answers may be analysed
  by OpenAI.

## Security model

- **No accounts.** Each form has a secret manage token (stored only as a hash on the server) sent
  as the `X-Manage-Token` header. Manage links carry it in the URL fragment.
- **Admin** endpoints need `X-Admin-Key` and are rate limited (429). An admin close **locks** a
  form: the owner cannot publish or reopen it (409) until an admin unlocks it.
- **Respondents** are anonymous. Only a salted one-way IP hash and the browser type are stored,
  for rate limiting and abuse checks. Request bodies over 256 KB are rejected (413).
- **Frontend** is served by nginx (non-root) with a strict Content-Security-Policy,
  `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, and access logs without query strings
  or referrers.
- In production the backend refuses to start with placeholder or short secrets.
- Dependencies are audited in CI (`pip-audit`, `npm audit`) and kept current by Dependabot.

## Testing

```bash
# Backend (needs PostgreSQL; unset the OpenAI key so tests never call the API)
cd backend
env -u OPENAI_API_KEY .venv/Scripts/python -m pytest

# Frontend
cd frontend
npm run type-check && npm run lint && npx vitest run && npm run build
```

See [docs/RUNNING.md](docs/RUNNING.md) for all CI checks.

## Project structure

```
backend/            FastAPI app (routers, services, models, schemas, security), Alembic, tests
frontend/           React + Vite + TypeScript SPA (pages, components, hooks, services), nginx config
docs/RUNNING.md     Detailed local setup and checks
docker-compose.yml       Production-like stack (Postgres, API, nginx SPA)
docker-compose.dev.yml   Development stack with hot reload
.github/            CI workflow and Dependabot config
PRPs/, skills/, agents/, .claude/commands/   AI-assisted development workflow (see below)
```

## Built with

Backend: FastAPI, SQLAlchemy 2, Alembic, PostgreSQL, OpenAI SDK. Frontend: React, Vite,
TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, react-hook-form + zod, Recharts, qrcode.react.

The project was generated from a MicroSaaS template with an AI agent workflow: the product brief in
`INITIAL.md` was turned into a blueprint with `/generate-prp` (see `PRPs/`), then built by
specialised agents (`agents/`) following the guides in `skills/`.
