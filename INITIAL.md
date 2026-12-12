# INITIAL.md - FeedbackHub – Customer Feedback SaaS Product Definition

> Creates feedback forms, shares them via QR codes, collects reviews, performs AI sentiment analysis, and displays analytics.
> (Extended from "Feedback Forms Generator" in v1.1.)

---

## PRODUCT

### Name
FeedbackHub – Customer Feedback SaaS

### Description
A web app for building feedback forms (from scratch or from review templates), sharing them
with a public link and a printable QR code, collecting customer reviews, scoring every text
answer with AI sentiment analysis (OpenAI), and showing analytics. Creators pick from six question types, publish the form, and
get a per-question summary with charts plus a CSV export. Nobody signs in: creators
control a form through a secret manage link, and respondents just open the public
link and answer.

### Target User
Businesses, restaurants, startups, and service providers who want quick customer feedback
(e.g. a QR code on a table or receipt) without setting up accounts or paying for a survey tool.

### Type
- [x] SaaS (Software as a Service)

---

## TECH STACK

### Backend
- [x] FastAPI + Python 3.11+

### Frontend
- [x] React + Vite + TypeScript

### Database
- [x] PostgreSQL + SQLAlchemy + Alembic

### Authentication
- [x] No user accounts (see "Access Model" below)

### UI Framework
- [x] Tailwind CSS + shadcn/ui (charts via Recharts, QR codes via qrcode.react)

### AI
- [x] OpenAI API for sentiment analysis and theme summaries (optional; app works without a key)

### Payments
- [ ] None

---

## ACCESS MODEL (replaces the Authentication module)

There are no user accounts, logins, JWTs or OAuth.

- **Public link** `/f/{slug}`: anyone can view a published form and submit a response.
- **Manage link** `/manage/{form_id}?token={manage_token}`: whoever holds it can edit the
  form, see its responses and export them. The token comes back once, when the form is
  created. It is a random value of 32+ bytes, stored only as a hash, and sent in the
  `X-Manage-Token` header on API calls.
- **"My forms"** list: the frontend keeps the forms created in this browser
  (id, title, token) in `localStorage`. Clearing the browser loses that list, but the
  manage links still work. The UI must tell the creator to save their manage link.
- **Admin**: the `/admin` pages and `/api/v1/admin/*` endpoints need the `ADMIN_API_KEY`
  environment variable, sent in the `X-Admin-Key` header. They can see and manage all forms.

---

## MODULES

### Module 1: Forms (Form Builder)

**Description:** Create and edit forms and their questions, then publish, close,
duplicate or delete them.

**Models:**
- Form: id (UUID), slug (unique, URL-safe), manage_token_hash, title, description,
  status (draft | published | closed), thank_you_message, created_at, updated_at,
  published_at, closed_at
- Question: id, form_id (FK, cascade delete), type (short_text | long_text |
  multiple_choice | checkboxes | rating | yes_no), label, help_text, required (bool),
  options (JSONB list of strings; only for multiple_choice/checkboxes),
  position (int), created_at, updated_at

**API Endpoints:**
- POST   /api/v1/forms - Create a form (returns form + manage_token **once**)
- GET    /api/v1/forms/{id} - Get a form with its questions (manage token)
- PUT    /api/v1/forms/{id} - Update title/description/thank-you message (manage token)
- DELETE /api/v1/forms/{id} - Delete the form, its questions and its responses (manage token)
- POST   /api/v1/forms/{id}/publish - draft/closed → published (manage token; needs ≥1 question)
- POST   /api/v1/forms/{id}/close - published → closed (manage token)
- POST   /api/v1/forms/{id}/duplicate - Copy as a new draft with a new slug and token (manage token)
- POST   /api/v1/forms/{id}/questions - Add a question (manage token)
- PUT    /api/v1/forms/{id}/questions/{qid} - Update a question (manage token)
- DELETE /api/v1/forms/{id}/questions/{qid} - Delete a question (manage token)
- PUT    /api/v1/forms/{id}/questions/order - Reorder questions by id list (manage token)

**Frontend Pages:**
- / - Landing page + "My forms" (from localStorage) + "Create form" button
- /manage/{id}?token=... - Form builder (add/edit/reorder questions, publish/close)
- /manage/{id}/preview?token=... - Preview as a respondent sees it

---

### Module 2: Responses (Public Form & Collection)

**Description:** Respondents fill in and submit a published form without an account.
Creators view the responses one by one and export them to CSV.

**Models:**
- Response: id (UUID), form_id (FK, cascade delete), submitted_at,
  ip_hash (for rate limiting only, salted SHA-256), user_agent
- Answer: id, response_id (FK, cascade delete), question_id (FK), value (JSONB:
  string for text/yes_no, string for multiple_choice, list for checkboxes, int 1–5 for rating)

**API Endpoints:**
- GET  /api/v1/public/forms/{slug} - Get a published form for respondents (no tokens exposed)
- POST /api/v1/public/forms/{slug}/responses - Submit a response (validated against question types/required)
- GET  /api/v1/forms/{id}/responses - Paginated list of responses (manage token)
- GET  /api/v1/forms/{id}/responses/{rid} - Get one response (manage token)
- DELETE /api/v1/forms/{id}/responses/{rid} - Delete a response (manage token)
- GET  /api/v1/forms/{id}/responses/export.csv - CSV export, one column per question (manage token)

**Frontend Pages:**
- /f/{slug} - Public form (mobile-friendly; shows "closed" message if not published)
- /f/{slug}/thanks - Thank-you page
- /manage/{id}/responses?token=... - Response list + single response view + Export CSV

---

### Module 3: Insights (Analysis)

**Description:** Summarizes a form's responses: a count over time and a summary for
each question.

**API Endpoints:**
- GET /api/v1/forms/{id}/insights - Totals, daily counts, and a summary for each question (manage token):
  - multiple_choice / checkboxes / yes_no → count and % per option
  - rating → average, distribution 1–5
  - short_text / long_text → latest 50 answers + total count

**Frontend Pages:**
- /manage/{id}/insights?token=... - Summary page: response trend line, a bar chart
  per choice question, rating averages, and lists of text answers
- / ("My forms") doubles as the dashboard: each form card shows status and response count

---

### Module 4: Admin Panel

**Description:** Admin-only interface, protected by `ADMIN_API_KEY`.

**API Endpoints:**
- GET    /api/v1/admin/stats - Totals: forms, published forms, responses, responses last 7 days
- GET    /api/v1/admin/forms - Paginated, searchable list of every form
- POST   /api/v1/admin/forms/{id}/close - Force-close a form (e.g. abuse)
- DELETE /api/v1/admin/forms/{id} - Delete any form

**Frontend Pages:**
- /admin - Ask for the admin key (kept in sessionStorage), then show platform stats
- /admin/forms - Form management table

---

### Module 5: AI Sentiment & Sharing

**Description:** Scores customer text answers as positive, neutral or negative with OpenAI,
summarizes common themes, and makes forms easy to share in person with a QR code and review templates.

**Models:** Answer gains sentiment, sentiment_score (−1..1), sentiment_status and sentiment_analyzed_at;
new FormSummary (cached AI summary + themes).

**API Endpoints:**
- GET  /api/v1/templates - List form templates
- POST /api/v1/forms/{id}/sentiment/retry - Re-queue pending/failed analysis (manage token)
- GET  /api/v1/forms/{id}/ai-summary - Cached theme summary (manage token)
- POST /api/v1/forms/{id}/ai-summary - Generate/refresh summary (manage token)

**Frontend:** template picker on create, QR panel in the share dialog, sentiment badges on
responses, sentiment donut, trend chart and AI summary card on Insights.

See PRPs/feedback-forms-generator-prp.md Module 5 for full details.

---

## MVP SCOPE

### Must Have (MVP)
- [x] Build a form with 6 question types (short text, long text, multiple choice, checkboxes, rating 1–5, yes/no)
- [x] Publish and share a public link
- [x] Respondents submit answers without an account
- [x] View responses and export them to CSV
- [x] Per-question summary with charts
- [x] Admin panel (stats, list/close/delete forms)
- [x] Review templates (Customer review, Restaurant, Service, Event)
- [x] QR code for the public link (PNG/SVG download, print card)
- [x] AI sentiment per text answer + sentiment breakdown/trend + AI theme summary

### Nice to Have (Post-MVP)
- [ ] Optional creator accounts (claim forms with email/password)
- [ ] Email notifications for new responses
- [ ] File-upload question type
- [ ] Themes/branding (logo, colors) per form
- [ ] Conditional logic (show question X if answer Y)
- [ ] Response limits and form close dates
- [ ] Embed widget (iframe/script) for websites
- [ ] Payments/paid plans

---

## ACCEPTANCE CRITERIA

### Access Model
- [ ] Creating a form returns a manage link exactly once; the DB stores only its hash
- [ ] Manage endpoints return 401 without a token and 403 with a wrong one
- [ ] Public endpoints never return the manage token or its hash
- [ ] Admin endpoints return 401 without a valid `X-Admin-Key`
- [ ] "My forms" lists forms created in the current browser

### Forms
- [ ] Creator can add, edit, delete and reorder questions of all 6 types
- [ ] Choice questions need at least 2 non-empty options
- [ ] A form can't be published with zero questions
- [ ] Duplicate creates a new draft with a new slug and token, and no responses
- [ ] Editing a published form keeps its existing answers readable

### Responses
- [ ] A published form at /f/{slug} can be submitted without an account
- [ ] Draft and closed forms reject submissions (409) and show a clear message
- [ ] Required questions are enforced on both frontend and backend
- [ ] Answer values are validated against the question type (e.g. rating 1–5, option is in the list)
- [ ] CSV export has one row per response and one column per question; checkbox answers are joined with "; "
- [ ] CSV cells starting with =, +, -, @ are escaped (CSV-injection safe)

### Insights
- [ ] Totals and the daily response trend are correct
- [ ] Choice questions show a count and % per option; ratings show the average and distribution
- [ ] Text questions list their latest answers
- [ ] A form with zero responses shows a useful empty state

### Admin
- [ ] Admin sees platform stats and can search, close and delete any form

### Quality
- [ ] All API endpoints documented in OpenAPI
- [ ] Backend test coverage 80%+
- [ ] Frontend TypeScript strict mode passes
- [ ] Docker builds and runs successfully

---

## SPECIAL REQUIREMENTS

### Security
- [x] Rate limiting on public submission (e.g. 10/min per IP per form) and on form creation
- [x] Input validation on all endpoints (Pydantic), with limits on text length and option count
- [x] SQL injection prevention (SQLAlchemy ORM only)
- [x] XSS prevention (never render answers as HTML)
- [x] Manage tokens and admin key compared in constant time (`secrets.compare_digest`)
- [x] Manage token removed from the browser URL after load (history.replaceState) and
      kept out of server logs
- [x] CORS restricted to the frontend origin
- [x] Honeypot field on public forms to cut down bot submissions

### AI Safety & Privacy
- [x] Only answer text + question label are sent to OpenAI (no IPs, tokens or ids)
- [x] Answers are passed as data, with a classify-only system prompt (prompt-injection safe)
- [x] Analysis runs in the background; submissions never wait on OpenAI
- [x] Tests mock OpenAI

### Integrations
- [x] OpenAI API (sentiment + summaries)
- [ ] Email service (post-MVP)
- [ ] Payments (not needed)
- [ ] File upload service (post-MVP)

---

## AGENTS

> These agents build the product. Definitions are in `agents/`.

| Agent | Role | Works On |
|-------|------|----------|
| ORCHESTRATOR | Plans and coordinates the build | Whole project |
| DATABASE-AGENT | Creates models and migrations | Form, Question, Response, Answer |
| BACKEND-AGENT | Builds API endpoints and services | Forms, Responses, Insights, Admin APIs |
| FRONTEND-AGENT | Creates UI pages and components | Builder, public form, insights, admin |

Docker/CI, testing and review are covered by `skills/DEPLOYMENT.md` and `skills/TESTING.md`.

---

# READY?

```bash
/generate-prp INITIAL.md
```

Then:

```bash
/execute-prp PRPs/feedback-forms-generator-prp.md
```
