# ExamFlow

**Exam scheduling, booking and rubric-based grading for vivas, practicals and project demos.**

ExamFlow is a full-stack web app with a **Flask REST API** and a **Vue 3 single-page front end**.
Administrators set up courses and exams, examiners publish sessions and grade students against a weighted rubric,
and students book a seat, get reminders and see their results with feedback.

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.1-000000?logo=flask)
![Vue](https://img.shields.io/badge/Vue-3.5-42b883?logo=vuedotjs&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-SQLAlchemy%202-003B57?logo=sqlite)
![Tests](https://img.shields.io/badge/tests-pytest-0A9EDC?logo=pytest)

---

## Contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [Quick start](#quick-start)
- [Demo accounts](#demo-accounts)
- [How it works](#how-it-works)
- [REST API](#rest-api)
- [Project structure](#project-structure)
- [Configuration](#configuration)
- [Command-line tools](#command-line-tools)
- [Running the tests](#running-the-tests)
- [Troubleshooting](#troubleshooting)
- [Roadmap](#roadmap)

---

## Features

### For everyone
- Modern landing page with a product tour, FAQ and live platform statistics
- Light and dark themes (remembers your choice), responsive layout down to phone size
- In-app notifications with an unread badge, plus a profile page with password change
- Live **API reference** at `/docs`, generated from the server's own route table

### Administrators
- Dashboard with KPIs, a 14-day booking chart, exams-by-phase donut chart, seat utilisation and an activity log
- Manage **courses** (colour-coded), **exams** (with four time windows) and **people**
- Approve or reject examiner applications, suspend and reactivate accounts
- Search every booking, **move** a student to another session or **cancel** with a reason (the student is notified)
- Publish, archive and restore exams; export results as **CSV**

### Examiners
- Dashboard with a live countdown to the next session and a grading queue
- **Rubric builder**: weighted criteria with guidance notes, reorderable, locked once grading starts
- Add sessions one by one or **generate a whole day** of back-to-back sessions (overlaps are detected and skipped)
- Session rosters with attendance (mark absent)
- **Grading screen** with sliders, per-criterion comments and a live score, percentage and grade preview
- Save drafts, then publish one result or all of them at once
- Exam analytics: average, median, pass rate, score distribution and per-criterion averages

### Students
- Dashboard with a countdown to the next exam, a performance trend chart and exams open for booking
- **Exam catalogue** with search, course and type filters
- Pick a day and a session, then **book, reschedule or cancel** while booking is open
- Tickets with a booking reference and an **"Add to calendar" (.ics)** download
- Results with a score ring, letter grade, class-average comparison, rubric breakdown and examiner feedback

---

## Tech stack

| Layer | Technology |
| --- | --- |
| API | Python 3.10+, Flask 3 (app factory + blueprint), JSON everywhere |
| Auth | JWT bearer tokens (Flask-JWT-Extended), role claims, password hashing (Werkzeug) |
| Data | SQLAlchemy 2 typed models via Flask-SQLAlchemy, SQLite by default |
| Validation | Small declarative schema layer (`examflow/utils/validation.py`) with per-field errors |
| Front end | Vue 3 (ES modules from a CDN, **no build step**), a hand-written router and store |
| Styling | Hand-written CSS design system (tokens, components, light/dark themes), Bootstrap Icons, Inter / Plus Jakarta Sans |
| Charts | Custom SVG components (bar, donut, score ring), with no chart library |
| Tests | pytest (auth, permissions, the full booking → grading flow, seed data) |

---

## Quick start

> **You need:** [Python 3.10 or newer](https://www.python.org/downloads/) and an internet connection
> (the page loads Vue, icons and fonts from public CDNs).

### Option A: VS Code (recommended)

1. Extract the zip and open the `ExamFlow` folder in VS Code (**File → Open Folder…**).
2. Open a terminal (**Terminal → New Terminal**) and run:

   **Windows (PowerShell)**
   ```powershell
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   python run.py
   ```

   **macOS / Linux**
   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   python run.py
   ```

3. Open **http://127.0.0.1:5000** in your browser.

After the first setup you can also press **F5** in VS Code (the "Run ExamFlow" launch configuration is included).
Pick the `.venv` interpreter when VS Code asks (**Ctrl+Shift+P → Python: Select Interpreter**).

> If PowerShell refuses to run `Activate.ps1`, run
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, then try again.

### Option B: plain terminal

The same commands work in any terminal. Stop the server with **Ctrl+C**.

On first start ExamFlow creates `instance/examflow.db` and fills it with realistic demo data
(courses, exams in every phase, sessions, bookings and graded results), all dated relative to today.

---

## Demo accounts

The sign-in page has one-click **demo buttons**, so you don't need to type anything. You can also sign in manually:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@examflow.test` | `Admin@123` |
| Examiner | `meera.krishnan@examflow.test` | `Examiner@123` |
| Student | `aarav.sharma@examflow.test` | `Student@123` |

Other seeded people use the same password as their role. One examiner application is waiting
for approval and one student is suspended, so every admin action has something to work on.

> These accounts are for local demos only. Set `DEMO_MODE=false` and change the secret keys before deploying anywhere.

---

## How it works

```mermaid
flowchart LR
    subgraph Browser
      SPA[Vue 3 SPA<br/>router · store · views]
    end
    subgraph Flask
      API[/api/v1 blueprint/]
      Guards[JWT guards<br/>role checks]
      Services[Services<br/>booking · grading · scheduling · notify]
      Models[(SQLAlchemy models)]
    end
    SPA -- fetch + Bearer token --> API
    API --> Guards --> Services --> Models
    Models --> DB[(SQLite)]
```

Flask serves a single HTML shell for every non-API URL. The Vue app reads the URL, lazy-loads the page component
and talks to the API with `fetch`. Every screen in the UI is built on the same public endpoints listed at `/docs`.

### Exam life cycle

Each exam has four time windows. Its **phase** is calculated from them, never stored, so it is always correct:

| Phase | Meaning |
| --- | --- |
| Draft | Only staff can see it |
| Upcoming | Published, session setup hasn't started |
| Session setup | Examiners can add sessions |
| Booking soon | Setup done, booking opens later |
| Booking open | Students can book, move or cancel |
| Evaluation | Booking closed; sessions run and get graded |
| Archived | Kept for the record, read-only |

### Business rules (enforced by the API)

- A student holds **at most one active booking per exam** and can't book a full or already-started session.
- Students can reschedule or cancel only while booking is open and before the session starts.
- An examiner can't have two sessions that overlap in time.
- Grading is allowed once a session has started; students see a result only after it is **published**.
- Final mark = Σ(score ÷ max × weight) ÷ Σ(weight) × total marks.
- Grades: **A+** ≥ 90 %, **A** ≥ 80, **B** ≥ 70, **C** ≥ 60, **D** ≥ 50, **E** below 50 but at or above the pass mark, **F** below the pass mark.
- Seat counts are computed from bookings, so they can never drift out of sync.

---

## REST API

Base URL: `http://127.0.0.1:5000/api/v1`. The full, searchable list is at **`/docs`** in the app,
or as JSON at `GET /api/v1/`.

```bash
# 1. Sign in and copy the token from the response
curl -X POST http://127.0.0.1:5000/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "aarav.sharma@examflow.test", "password": "Student@123"}'

# 2. Call any endpoint with it
curl http://127.0.0.1:5000/api/v1/exams -H "Authorization: Bearer <token>"
```

| Area | Endpoints (selection) |
| --- | --- |
| Auth | `POST /auth/register`, `POST /auth/login`, `GET/PATCH /auth/me`, `POST /auth/me/password` |
| Dashboards | `GET /dashboard/admin`, `/dashboard/examiner`, `/dashboard/student`, `GET /activity` |
| People | `GET/POST /users`, `POST /users/{id}/approve`, `/suspend`, `/reactivate`, `GET /examiners` |
| Courses | `GET/POST /courses`, `PATCH/DELETE /courses/{id}` |
| Exams | `GET/POST /exams`, `GET/PATCH/DELETE /exams/{id}`, `GET /exams/{id}/analytics`, `GET /exams/{id}/results.csv` |
| Rubric | `POST /exams/{id}/criteria`, `PATCH/DELETE /criteria/{id}`, `PUT /exams/{id}/criteria/order` |
| Sessions | `GET/POST /slots`, `POST /slots/batch`, `PATCH/DELETE /slots/{id}`, `GET /slots/{id}/roster` |
| Bookings | `GET/POST /bookings`, `POST /bookings/{id}/cancel`, `/reschedule`, `/attendance`, `GET /bookings/{id}/calendar.ics` |
| Results | `GET/PUT /bookings/{id}/result`, `POST /bookings/{id}/result/publish`, `GET /grading/queue`, `GET /me/results` |
| Notifications | `GET /notifications`, `POST /notifications/{id}/read`, `POST /notifications/read-all` |

Errors always look like this (with per-field messages for validation problems):

```json
{ "error": { "message": "Please fix the highlighted fields.", "code": "validation_failed",
             "fields": { "email": "Enter a valid email address." } } }
```

---

## Project structure

```
ExamFlow/
├── run.py                  # Entry point: python run.py
├── requirements.txt
├── .env.example            # Copy to .env to change settings
├── examflow/
│   ├── __init__.py         # App factory, SPA fallback route, auto-seed
│   ├── config.py           # Settings (read from environment / .env)
│   ├── extensions.py       # db, jwt
│   ├── errors.py           # ApiError classes + JSON error handlers
│   ├── cli.py              # flask seed / create-admin
│   ├── seed.py             # Realistic demo data, relative to today
│   ├── models/             # User, Course, Exam, Criterion, Slot, Booking, Result, Notification, Activity
│   ├── services/           # Business rules: booking, grading, scheduling, notifications
│   ├── api/                # One module per resource + guards and serializers
│   ├── utils/              # Validation, clock, CSV/ICS export
│   ├── templates/index.html
│   └── static/
│       ├── css/            # tokens · base · components · layout · pages
│       ├── img/
│       └── js/
│           ├── main.js     # Boots the Vue app
│           ├── core/       # api client, router, store, formatting, toasts/dialogs
│           ├── components/ # UI kit, charts, app shell, exam form
│           └── views/      # public · admin · examiner · student · shared pages
└── tests/                  # pytest suite
```

---

## Configuration

Copy `.env.example` to `.env` and edit it. All settings are optional for local use.

| Variable | Default | Purpose |
| --- | --- | --- |
| `SECRET_KEY`, `JWT_SECRET_KEY` | dev values | **Change before deploying.** Sign tokens and sessions |
| `TOKEN_TTL_HOURS` | `12` | How long a sign-in lasts |
| `DATABASE_URL` | `sqlite:///examflow.db` | Any SQLAlchemy URL; relative SQLite paths live in `instance/` |
| `DEMO_MODE` | `true` | Show one-click demo sign-in buttons |
| `AUTO_SEED` | `true` | Load demo data into an empty database on start |
| `PORT` | `5000` | Port used by `python run.py` |
| `FLASK_DEBUG` | `1` | Auto-reload on code changes |

---

## Command-line tools

```bash
flask --app run seed            # load demo data into an empty database
flask --app run seed --reset    # wipe everything and start fresh (dates move to "today")
flask --app run create-admin    # create your own administrator account
```

Tip: run `seed --reset` before a presentation so every countdown and "booking open" window is current.

---

## Running the tests

```bash
pytest
```

The suite uses an in-memory database and covers sign-up and approval, permissions, rubric building,
batch sessions with overlap detection, booking rules, rescheduling, grading maths, publishing, CSV/ICS exports
and the demo seed.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| `python` is not recognised | Install Python from python.org and tick **"Add python.exe to PATH"**, or use `py` instead of `python` |
| `Activate.ps1 cannot be loaded` | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, then reopen the terminal |
| "ExamFlow could not start" or an endless loading bar | The page needs internet access to load Vue from the CDN; check your connection or firewall, then refresh |
| `Address already in use` | Another app uses port 5000; run with `PORT=5050` in `.env` |
| Countdown / windows look old | `flask --app run seed --reset` regenerates the demo data around today's date |

---

## Roadmap

- Email reminders 24 hours before each session
- Waiting lists for full sessions
- PostgreSQL + Docker deployment recipe
- Bulk student import from CSV

---

## Author

Built by **[Rishu Raj]** · [GitHub](https://github.com/RishuRaj-Debug)
