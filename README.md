# Task Manager API

A lightweight, multi-user task management API with JWT authentication and a
plain HTML/CSS/JS frontend.

**Stack:** Python 3 + Flask + SQLAlchemy + SQLite (swappable for Postgres/MySQL) +
Flask-JWT-Extended + Flask-Bcrypt.

---

## 1. Project structure

```
task-manager-api/
├── app/
│   ├── __init__.py        # app factory, extension wiring, error handlers
│   ├── extensions.py      # db / jwt / bcrypt instances
│   ├── models.py          # User, Task, TokenBlocklist
│   └── routes/
│       ├── auth.py        # register / login / logout / me
│       └── tasks.py       # task CRUD + filtering
├── frontend/
│   ├── index.html         # login/register + dashboard markup
│   ├── style.css
│   └── app.js              # talks to the API via fetch()
├── config.py               # reads all config from environment variables
├── run.py                  # entrypoint
├── requirements.txt
├── .env.example             # copy to .env and fill in
└── README.md
```

## 2. Setup

Requires Python 3.10+.

```bash
cd task-manager-api

# 1. Create and activate a virtual environment
python3 -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate

# 2. Install dependencies
pip install -r requirements.txt

# 3. Configure environment variables
cp .env.example .env
# Open .env and set your own SECRET_KEY / JWT_SECRET_KEY.
# You can generate one with:
python3 -c "import secrets; print(secrets.token_hex(32))"

# 4. Run the API (creates taskmanager.db automatically on first run)
python3 run.py
```

The API is now running at `http://127.0.0.1:5000`.

### Running the frontend

The frontend is static (no build step). Serve it with any static file
server, e.g.:

```bash
cd frontend
python3 -m http.server 8080
```

Then open `http://127.0.0.1:8080` in your browser. It talks to the API at
`http://127.0.0.1:5000/api` (configured at the top of `app.js` as
`API_BASE` — change this if you deploy the API elsewhere).

### Using a different database

By default the app uses SQLite (zero setup, a single `taskmanager.db`
file). To use PostgreSQL or MySQL instead, just change `DATABASE_URL` in
`.env`, e.g.:

```
DATABASE_URL=postgresql://user:password@localhost:5432/taskdb
```

No code changes are needed — SQLAlchemy handles the rest (make sure the
matching driver, e.g. `psycopg2-binary`, is installed).

---

## 3. API reference

All responses are JSON. Protected endpoints require an
`Authorization: Bearer <token>` header.

### Auth

| Method | Endpoint             | Auth? | Description                          |
|--------|-----------------------|-------|---------------------------------------|
| POST   | `/api/auth/register`  | No    | Create an account, returns a token   |
| POST   | `/api/auth/login`     | No    | Log in, returns a token              |
| POST   | `/api/auth/logout`    | Yes   | Revokes the current token             |
| GET    | `/api/auth/me`        | Yes   | Returns the current user              |

**Register / Login body:**
```json
{ "email": "user@example.com", "password": "at-least-8-chars" }
```
**Response:**
```json
{ "access_token": "...", "user": { "id": "...", "email": "...", "created_at": "..." } }
```

### Tasks

All task routes are under `/api/tasks` and require authentication. A user
can only ever see or modify their own tasks — requests for another user's
task ID return `404 Not Found` (not `403`, to avoid confirming the ID
exists).

| Method | Endpoint          | Description                                      |
|--------|-------------------|---------------------------------------------------|
| GET    | `/api/tasks`      | List the current user's tasks                     |
| GET    | `/api/tasks?status=todo&priority=high` | List with optional filters   |
| POST   | `/api/tasks`      | Create a task                                      |
| GET    | `/api/tasks/:id`  | Get a single task                                  |
| PATCH  | `/api/tasks/:id`  | Partial update (only send fields you want changed) |
| PUT    | `/api/tasks/:id`  | Full update                                        |
| DELETE | `/api/tasks/:id`  | Delete a task                                      |

**Task body (create/update):**
```json
{
  "title": "Write report",
  "description": "Q3 report for leadership",
  "due_date": "2026-08-01",
  "priority": "high",
  "status": "todo"
}
```
- `priority` must be one of `low`, `medium`, `high` (defaults to `medium`).
- `status` must be one of `todo`, `inprogress`, `done` (defaults to `todo`).
- `due_date` is `YYYY-MM-DD` or `null`.
- `title` is required on create; all other fields are optional.

**Validation errors** return `400` with a `details` object mapping field
name to message, e.g.:
```json
{ "error": "Validation failed.", "details": { "priority": "priority must be one of ['high', 'low', 'medium']." } }
```

---

## 4. Security notes

- Passwords are hashed with bcrypt (`Flask-Bcrypt`), never stored in plain text.
- JWTs are signed with `JWT_SECRET_KEY` and validated on every protected route.
- Logout revokes the specific token by storing its `jti` in a `token_blocklist`
  table; revoked tokens are rejected even if not yet expired.
- Every task query is scoped to `user_id == current_user`, so there is no
  cross-user data access — verified in manual testing (a second user gets
  `404` for another user's task ID on read, update, and delete).
- All config (secrets, DB URL, token lifetimes) comes from environment
  variables — nothing is hardcoded, and `.env` is excluded from version
  control (see `.gitignore`).
- Input validation runs on every write endpoint (registration, login, and
  task create/update) with clear per-field error messages.

## 5. Design notes / trade-offs

- **Flask over Django/DRF**: the brief asks for something lightweight;
  Flask + SQLAlchemy keeps the surface area small while still being fully
  production-capable.
- **SQLite by default**: zero setup for reviewers; swap `DATABASE_URL` for
  Postgres/MySQL in production, no code changes required.
- **UUID primary keys**: avoids leaking sequential IDs (e.g. total user/task
  counts) and makes IDs safe to expose in URLs.
- **Blocklist-based logout**: simplest correct way to support true token
  invalidation with stateless JWTs, at the cost of one DB check per
  authenticated request. For high-traffic production use, this table would
  typically live in Redis with a TTL matching token expiry.
- **PATCH vs PUT**: both are supported on the same route; PATCH validates
  only the fields present in the request body, PUT expects a full task
  representation.
