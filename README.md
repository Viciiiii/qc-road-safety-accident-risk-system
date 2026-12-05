# QC Road Safety — Accident Risk System

A web app that shows Quezon City LGU staff which road corridors to prioritize next month, and gives an instant priority estimate for newly reported crashes. It is the working prototype for the thesis **"A Comparative Analysis of Random Forest, Support Vector Machine, and Naïve Bayes in Predicting Priority Levels of Road Accident Incidents for LGU Resource Allocation in Quezon City."**

> **This is a prototype, not a system for live emergency response.** Read [Limitations](#limitations) before relying on any number it shows.

## What it does

| Page | What it's for |
|---|---|
| **Dashboard** | Which corridors are High, Medium and Low priority for next month, the corridors with the highest severity scores, and the corridors rising faster than the rest of the city |
| **Risk Areas** | All 29 monitored corridors ranked, with each one's trend (▲ Rising, → Steady, ▼ Falling), search, priority and trend filters, and sorting |
| **Map** | The corridors on a map, coloured by priority level, with each one's trend in its popup |
| **Report Incident** | Staff log a crash; Random Forest, SVM and Naive Bayes each estimate its impact, which combined with the corridor's crash likelihood gives its priority level |
| **Records** | Incidents staff have logged (stored in PostgreSQL). An admin records the real outcome, which then counts toward the corridor ranking, and exports confirmed incidents as CSV for retraining. Each confirmed incident shows whether the estimate was correct, underestimated or overestimated; incidents can be sorted most urgent first |
| **Analytics** | How priority is decided (likelihood × impact) and how well each model's priority matched reality in 2025; accuracy, precision, recall and feature importance of the three models' impact estimates; their live results on incidents logged in the app |
| **Accounts** *(admin only)* | Create staff accounts (with a one-time temporary password), reset passwords, disable access, see last sign-in |
| **Settings** | Dark mode, English/Tagalog (navigation and headings only), model status, change your password |

A corridor's **priority level** comes from its **severity score** over the 12 most recent months of MMDA data: each crash counts in **EPDO points** (equivalent property-damage-only crashes): 1 if it only damaged property, 5 if someone was injured, and 81 if someone died. The 81 is the Metro Manila crash-cost ratio (a fatal crash costs about 81 times a property-damage-only one, De Leon, Cal & Sigua 2005, Table 12); the 5 is an assumption, because the MMDA data doesn't separate serious from minor injuries (see *Corridor ranking: tested on 2025*). The top 10 corridors are High priority, the next 10 Medium, and the remaining 9 Low. Crashes that staff log and an admin confirms are added to the score straight away, including ones dated after the MMDA data ends (they're the newest information available); unconfirmed ones are not. The logic is in `backend/app/ranking.py`.

## How "priority" is defined

**Impact (what the models predict).** The MMDA data has no priority column, so each crash's impact is taken from its recorded outcome:

| MMDA `Classification` | Impact |
|---|---|
| Fatal | **High** |
| Non Fatal Injury | **Medium** |
| Damage to Property | **Low** |

This measures how bad the outcome turned out to be. The data is MMDA road crash records for Quezon City, 2022–2025 (128,827 records: 75.2% Low, 24.4% Medium, 0.36% High). The raw data is not included in this repository.

**An incident's priority = likelihood × impact.** High priority shouldn't require a death, and a crash on a road where crashes keep happening matters more. So each logged incident's priority combines:

- **Likelihood:** how often crashes happen on its corridor. The 29 corridors are ranked by number of crashes in the ranking's 12-month window; the top 10 are *Most likely*, the next 10 *Likely*, the rest *Unlikely*.
- **Impact:** the models' estimate when the crash is reported; the real outcome once an admin confirms it.

| Likelihood ↓ / Impact → | Damage only | Injury | Fatal |
|---|---|---|---|
| **Most likely** | Medium | High | High |
| **Likely** | Low | Medium | High |
| **Unlikely** | Low | Low | **High** (any fatal crash is High) |

The matrix and the 10 / 10 / 9 split are the team's choices; the Highway Safety Manual leaves such cutoffs to the agency (AASHTO, 2010, §4.2.3, p. 4-10), and the results barely change with other splits (below). The logic is in `backend/app/priority.py`.

**A corridor's priority** (Dashboard, Risk Areas, Map) is the separate 12-month severity ranking described above.

## Model results

These are the models' **impact** estimates (High = fatal), the hardest part to predict. The thesis compares Random Forest, SVM and Naive Bayes, so all three get exactly the same treatment:

- **Split by year.** Trained on 2022–2023 (58,445 crashes), settings and cutoffs chosen on 2024, tested **once** on all 35,504 crashes from 2025 (106 fatal). This is how the app is used: models built on past years, applied to crashes that come later.
- **Same inputs** for all three (85 in total), all known when a crash is reported: hour, minute, day, vehicle counts, engineered flags (night, rush hour, two-wheelers, motorcycle and bus/truck, hit pedestrian, ...), Month / Weather / Collision Type / Accident Factor as one column per value, and **street history**: how often crashes on the street, and on that street at that hour, were fatal in 2022–2023 (smoothed toward the citywide rate for streets with few crashes; for training crashes it is computed out-of-fold, so a crash never sees its own outcome).
- **Same tuning effort.** Six settings per model; the one with the best High PR-AUC on 2024 is kept.
- **No synthetic data.** No SMOTE or other oversampling: every model trains on the real 2022–2023 crashes only. The rare fatal class is handled with balanced class weights (Random Forest, SVM) or equal class priors (Naive Bayes).
- **Same cutoff rule.** Each model flags High when its High score reaches the cutoff that maximises F2 on 2024 (recall weighted above precision); otherwise the larger of Medium and Low wins.

Results on 2025:

| Model | Accuracy | Precision on High | Recall on High | PR-AUC (High) | Flagged High | Fatal caught | Fatal called Low |
|---|---|---|---|---|---|---|---|
| **Random Forest** | 81.0% | **16.1%** | 48.1% | **0.220** | 316 | 51 of 106 | **11** |
| SVM (linear) | **81.9%** | 13.3% | **50.9%** | 0.124 | 406 | 54 of 106 | 12 |
| Naive Bayes | 80.5% | 6.1% | 13.2% | 0.041 | 229 | 14 of 106 | 27 |

- **Random Forest ranks fatal crashes best.** It has the highest PR-AUC, precision on High and macro F1 (60.0%): about 1 in 6 of its High flags was a fatal crash, against 0.3% by chance (about 54 times better), and 76% were serious (fatal or injury). It also calls the fewest fatal crashes Low (11).
- **SVM has the highest accuracy and recall.** It is less precise than Random Forest but catches the most fatal crashes (54 of 106).
- **Naive Bayes is the weakest and least stable.** It scored well on 2024 but dropped on 2025; it assumes every input is independent, which crash data isn't.
- **Location helps, mostly for Random Forest.** Without the street history, Random Forest's precision falls from 16.1% to 9.7% and its PR-AUC from 0.220 to 0.153; SVM gains a little (0.116 → 0.124) and Naive Bayes doesn't benefit (0.041 with or without).
- On the 25,960 crashes on the 29 monitored corridors (what the app predicts), Random Forest scores 13.6% precision and 38.0% recall.

Random Forest's top inputs: two-wheelers involved, motorcycle count, motorcycle involved, car count and the street's fatal rate at that hour (the four street-history inputs together make up 16.8% of its importance). Every number is in `backend/models/priority_metadata.yaml`, including the tuning results for all 18 settings.

### Priority: likelihood × impact, tested on 2025

The same models, combined with each corridor's likelihood (from its 2024 crash count, so nothing from 2025 is used to set it), on the 25,960 crashes on the 29 corridors in 2025. 17.2% of them were really High (about 372 a month), against 0.3% under fatal-only.

| Model | Precision on High (95% range) | Recall on High | Accuracy | Flagged High per month |
|---|---|---|---|---|
| Random Forest | 54.1% (53.0–55.2%) | **90.5%** | 82.8% | 622 |
| SVM (linear) | 56.1% (54.9–57.2%) | 86.4% | **83.8%** | 572 |
| Naive Bayes | **65.6%** (63.7–67.5%) | 36.1% | 83.1% | 204 |

Precision is higher than in the table above because High is much more common, not because the models changed. Checks run before adopting it:

- **Stable likelihood levels:** from one year to the next, 86% of corridors kept their level (2022→23, 23→24, 24→25), and the corridors' crash-count ranking correlated at 0.96–0.97.
- **Not sensitive to the split:** Random Forest's precision stays at 53.8–55.5% with the top quarter as Most likely, with only the top 5, or with injury on a Likely corridor counted as High.
- **The fatal rule:** without it, 3 of the 71 fatal corridor crashes in 2025 (on Unlikely corridors) would only have been Medium; with it, all 71 are High, at no cost in precision.
- **Workload:** about 20 High incidents a day across the corridors (Random Forest), against fewer than 1 under fatal-only. Records can sort them most urgent first (High, then Random Forest's chance of a fatal crash).

The 95% ranges come from 1,000 bootstrap resamples of the 2025 corridor crashes. `train_models.py` writes these results to `priority_metadata.yaml` (`final_priority_2025_corridors`).

### Compared with the previous version

The previous models (48 inputs without location, settings tuned on a random 80/20 split, cutoffs set to keep recall high), retrained on 2022–2023 and tested on the same 2025 crashes:

| Model | Precision on High | Recall on High | Flagged High | PR-AUC (High) |
|---|---|---|---|---|
| Random Forest | 12.4% → **16.1%** | 58.5% → 48.1% | 498 → 316 | 0.221 → 0.220 |
| SVM (linear) | 2.9% → **13.3%** | 87.7% → 50.9% | 3,158 → 406 | 0.151 → 0.124 |
| Naive Bayes | 1.0% → **6.1%** | 84.0% → 13.2% | 8,805 → 229 | 0.041 → 0.041 |

Precision went up for all three because the new models raise far fewer false alarms; recall went down because the old cutoffs kept recall high whatever the cost. PR-AUC, which doesn't depend on a cutoff, shows Random Forest and Naive Bayes about the same and SVM slightly worse. (The previous version's own report, on a random 80/20 split, gave Random Forest 15.8% / 45.7%; a random split mixes the years and flatters the results, which is why the comparison now tests on a later year.)

Precision is still low in absolute terms because the records lack speed, helmet or seatbelt use, victim age and response time.

To retrain: `pip install -r requirements-train.txt`, then `python scripts/train_models.py <folder with the raw Excel files>`. It rebuilds all three models, the cutoffs and inputs (`priority_model_config.json`), the street history (`priority_street_history.json`) and `priority_metadata.yaml`, and reproduces the numbers above exactly.

### Corridor ranking: tested on 2025

To check whether past crashes predict next month's priority corridors, each month of 2025 was predicted from the 12 months before it (trained on 2022–2024, tested on 2025: 29 corridors × 12 months).

| Method | Accuracy | Precision on High | Recall on High |
|---|---|---|---|
| **12-month EPDO ranking (used in the app)** | **75.9%** | **86.7%** | **86.7%** |
| Same priority as last month | 72.7% | 88.3% | 88.3% |
| SVM (linear, scaled) | 74.1% | 81.9% | 94.2% |
| Random Forest | 72.7% | 87.6% | 88.3% |
| Naive Bayes | 70.4% | 94.9% | 77.5% |

A corridor kept the same priority level from one month to the next about 73% of the time. None of the three models beat the simple 12-month ranking, and their differences from "same as last month" were within the margin of error (about ±5 points), so the app uses the ranking. "Precision on High" here means: of the corridors ranked High, how many really were among the 10 worst the next month.

**The EPDO weights (1 / 5 / 81).** Following the Highway Safety Manual's EPDO method (AASHTO 2010, p. 4-11), each crash type's cost is divided by the cost of a property-damage-only crash, using Metro Manila costs from De Leon, Cal & Sigua (2005, Table 12, 2003 prices):

| Crash type | Cost per crash | ÷ ₱42,671 | Weight used |
|---|---|---|---|
| Fatal | ₱3,472,008 | 81.4 | **81** |
| Serious injury | ₱734,867 | 17.2 | (not separated in MMDA data) |
| Minor injury | ₱71,483 | 1.7 | (not separated in MMDA data) |
| Property damage only | ₱42,671 | 1 | **1** |

The MMDA data records "non-fatal injury" without saying whether it was serious or minor, so injury crashes get an assumed **5**, which is what you get if about one in five injury crashes is serious (0.21 × 17.2 + 0.79 × 1.7 ≈ 5). Sensitivity: with the fatal weight at 81, injury weights of 3, 5, 9 or 17.2 all give the same 2025 top 10 corridors.

Heavier fatal weights make the monthly ranking noisier, because fatal crashes are rare (about 1 per corridor per year): one death can lift a small road into the 10 worst for a month. With the earlier, unsourced weights 1 / 3 / 10, the same test gave 82.2% accuracy and 91.7% precision on High. The app uses 1 / 5 / 81 because those weights come from a published Metro Manila study.

### Corridor trends: rising faster than the city

Each corridor also gets a trend arrow. Its severity score for the last 6 months of MMDA data is compared with the 6 months before (now Jul–Dec 2025 vs Jan–Jun 2025), and that change is compared with the **citywide** change:

- **▲ Rising:** at least 15 points above the city's change (city +6% → the corridor is up 21% or more)
- **▼ Falling:** at least 15 points below it
- **→ Steady:** in between

Comparing with the city matters: November and December are busy everywhere, so comparing a corridor only with itself put 19 of 29 corridors on "rising" at the end of 2025. Confirmed incidents add their points to the period they fall in (anything newer than the MMDA data counts as recent), so a confirmed fatal crash (81 points) can tip a small road to Rising on its own, while a few minor ones barely move a busy road. Logs only ever add points, so they can't make a road look better.

Tested on 2022–2025 (every month, 29 corridors), measuring whether the corridor was still above or below the city's trend over the following 3 months:

| Arrow | Still true 3 months later | For comparison |
|---|---|---|
| ▲ Rising | 72% | Steady corridors: 46% (about a coin flip) |
| ▼ Falling | 72% | |
| Both | 72% (2025 alone: 70%) | Arrows change month to month 30% of the time |

Because a death weighs 81 points, the arrows react strongly to single fatal crashes. Arrows built on plain crash counts (every crash = 1) held up better in the same test (79%, and changed 23% of the time), so they are a possible alternative if steadier arrows are preferred.

A Rising corridor usually *stays* elevated, but doesn't usually keep *climbing*: roads that spike tend to settle back somewhat. So "Rising" means "grew faster than the city lately", not "will get worse every month". Several of the 9 corridors rising at the end of 2025 (for example IBP Road, Payatas Road and Timog Ave.) are only Medium or Low priority, which is the point: the trend can flag roads the ranking alone wouldn't.

### Live results in the app

When a crash is logged, all three models' estimates are saved. Once an admin confirms the real outcome, **Records** marks the Random Forest estimate as correct, underestimated (less serious than it turned out, the costlier mistake) or overestimated, and **Analytics** shows the same comparison for all three models. With only a handful of confirmed incidents these figures say little; the 2025 test results above remain the evaluation.

## Architecture

```
Browser (React)  ──HTTP/JSON──▶  FastAPI  ──▶  PostgreSQL   (corridors, monthly crash counts, incidents)
                                    └───────▶  scikit-learn models (RF, SVM, Naive Bayes)
```

**Stack:** React 19, Vite, Tailwind CSS 4, React Router, Leaflet · FastAPI, SQLAlchemy, PostgreSQL · scikit-learn 1.6.1

Logged incidents and accounts are stored in PostgreSQL, so every computer sees the same data. Only theme and language preferences are kept in the browser.

```
backend/
  app/
    main.py              FastAPI app, CORS, model loading at startup, sign-in required on all routes
    frontend.py          Production: serves the built frontend from the API (one address)
    auth.py              Password hashing, sessions, permission checks
    database.py          PostgreSQL connection
    models.py            Table definitions (users, user_sessions, incidents, risk_areas, corridor_monthly)
    schemas.py           API request/response shapes
    ranking.py           The 12-month severity ranking
    routers/
      auth.py            POST /api/auth/login  /logout  /change-password   GET /api/auth/me
      users.py           Admin only: GET/POST /api/users  POST /api/users/{id}/reset-password  PATCH /api/users/{id}
      risk_areas.py      GET  /api/risk-areas            (the corridor ranking)
      incidents.py       GET/POST /api/incidents   POST /api/incidents/{id}/confirm   POST /api/incidents/export
      predict.py         GET  /api/form-options    POST /api/predict-incident
    ml/features.py       Feature engineering, shared by training and the API
    ml/predictor.py      Loads the models, cutoffs and street history, runs predictions
  models/                Trained models, inputs and cutoffs (priority_model_config.json), street history, form options
  db/                    SQL scripts: create tables, seed corridors, monthly crash counts, model estimates
  scripts/               train_models.py, create_admin.py, build_form_options.py, build_corridor_monthly.py
  tests/                 Backend tests (pytest)
  requirements.txt       (requirements-train.txt adds retraining, requirements-dev.txt adds testing)
  .env.example
frontend/
  src/
    pages/               Dashboard, RiskAreas, MapView, ReportIncident, Records,
                         Analytics, Accounts, Settings, Login
    components/          layout (sidebar, shell) and ui (card, badge, ranking note)
    api/                 API client and data hooks
    auth/ incidents/ theme/ i18n/    App-wide state
    data/modelResults.js The models' real test-set results shown on Analytics and Report Incident
  tests/                 End-to-end (vitest) and browser (Playwright) tests
  .env.example
deploy/                  build.bat, start.bat (Windows), start.sh and a systemd service (Linux)
```

## Getting started

**You need:** Node.js 20.19+ (or 22.12+) · Python 3.11+ · PostgreSQL (developed on 18) with `psql` or pgAdmin.

### 1. Database

Run these once. In pgAdmin, use the Query Tool; with `psql`, run them as the `postgres` user. Pick your own password and use the same one in step 2.

```bash
psql -U postgres -c "CREATE DATABASE qc_road_safety;"
psql -U postgres -c "CREATE USER csrp2_app WITH PASSWORD 'choose-a-password';"
psql -U postgres -d qc_road_safety -c "GRANT ALL ON SCHEMA public TO csrp2_app;"
psql -U postgres -d qc_road_safety -f backend/db/01_create_tables.sql
psql -U postgres -d qc_road_safety -f backend/db/02_seed_risk_areas.sql
psql -U postgres -d qc_road_safety -f backend/db/03_corridor_monthly.sql
psql -U postgres -d qc_road_safety -f backend/db/04_model_estimates.sql
psql -U postgres -d qc_road_safety -f backend/db/05_auth.sql
psql -U postgres -d qc_road_safety -f backend/db/06_priority_matrix.sql
```

In pgAdmin, run the first two statements separately (`CREATE DATABASE` can't share a batch with other statements), then run the rest **connected to `qc_road_safety`**. The scripts are safe to run again.

**Already set up an earlier version?** Run only the scripts you haven't run yet, in order: `03_corridor_monthly.sql` (monthly crash table), `04_model_estimates.sql` (saves all three models' estimates), `05_auth.sql` (sign-in), `06_priority_matrix.sql` (likelihood × impact priority). They leave your existing data alone; incidents logged before 06 keep their older priority (fatal = High).

### 2. Backend

```powershell
cd backend
python -m venv venv
.\venv\Scripts\Activate.ps1          # macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
copy .env.example .env               # macOS/Linux: cp .env.example .env
```

Open `.env` and replace `your-password-here` with your database password, then start the server:

```powershell
uvicorn app.main:app --reload --port 8000
```

Wait for **"Prediction models loaded."** in the log (it takes a few seconds). The interactive docs are at `http://localhost:8000/docs`. Every route except sign-in answers 401 until you're signed in.

Create the first admin account (once). It asks for a name, email and password; the password is typed hidden:

```powershell
python scripts/create_admin.py
```

Run it again with the same email to reset a forgotten admin password.

### 3. Frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

### 4. Sign in

Sign in with the admin account you just created, then add staff on **Accounts**.

- **Emails** work in any letter case; **passwords** must match exactly.
- **New staff:** the admin enters a name and email; the system generates a temporary password, shown once. The staff member signs in with it and sees a reminder on every page until they choose their own in **Settings**. A forgotten password works the same way: the admin clicks **Reset password**.
- **Staying signed in:** 8 hours, or until the browser closes. Tick **Remember me** for 30 days. Signing out, a password change or reset, or disabling the account ends sessions straight away (a password change keeps only the current browser signed in).
- **Wrong passwords:** after 5 wrong attempts, that email is locked for 15 minutes.
- **What staff can't do:** open Accounts, confirm outcomes or export for retraining. The API enforces this, not just the menus.

Passwords are stored as bcrypt hashes. The session is an httpOnly cookie that page scripts can't read, and the database keeps only a hash of it.

## Running in production

`npm run dev` and `uvicorn --reload` are for development: they rebuild on every change and stop when you close the terminal. For an office deployment, build the frontend once and let the API serve it, so the whole app runs as **one program on one address** (`http://localhost:8000`). The pages and the API then share that address, so the sign-in cookie works without any CORS setup.

Set up the database and backend first (*Getting started*, steps 1–2, including `create_admin.py`). Then, on Windows:

```cmd
deploy\build.bat
deploy\start.bat
```

`build.bat` installs the frontend packages and writes `frontend\dist`. `start.bat` checks that the venv, `.env` and the build are there, then starts the server; if it ever stops, it starts again after 5 seconds. Open `http://localhost:8000`. After updating the frontend code, run `build.bat` again and restart `start.bat`. Backend changes only need the restart.

To let other computers on the network open it, start it with `deploy\start.bat 0.0.0.0` (they open `http://<this computer's IP>:8000`; allow port 8000 in Windows Firewall). A second value changes the port: `deploy\start.bat 0.0.0.0 8080`. Without a value, only this computer can open it.

**Start automatically when the computer turns on (Windows):** open Task Scheduler → *Create Task*. On *General*, tick *Run whether user is logged on or not*. On *Triggers*, add *At startup*. On *Actions*, add *Start a program* with the full path to `deploy\start.bat` (for example `C:\Personal Projects\csrp2\deploy\start.bat`), and `0.0.0.0` under *Add arguments* if other computers should reach it. On *Settings*, untick *Stop the task if it runs longer than*. PostgreSQL already starts with Windows.

**Linux server:** build with `cd frontend && npm ci && npm run build`, then use `deploy/start.sh`, or install `deploy/qc-road-safety.service` (instructions inside) so systemd starts it at boot and restarts it if it stops.

Everything runs as one server process (`--workers 1`): the wrong-password lockout is counted in memory, and one process is plenty for one LGU office. `GET /api/health` answers without signing in, for monitoring.

## Configuration

| Setting | Where | Default | What it does |
|---|---|---|---|
| `DATABASE_URL` | `backend/.env` | *(required)* | PostgreSQL connection. Keep the `postgresql+psycopg2://` prefix |
| `CORS_ORIGINS` | `backend/.env` | `http://localhost:5173,http://127.0.0.1:5173` | Browser addresses allowed to call the API (comma-separated, no trailing slash) |
| `COOKIE_SECURE` | `backend/.env` | `false` | Set to `true` when the site is served over HTTPS |
| `VITE_API_URL` | `frontend/.env.local` | development: port 8000 on the page's host name; production build: the page's own address | Where the frontend finds the API |
| `FRONTEND_DIST` | `backend/.env` | `frontend/dist` | The built frontend the API serves; `off` to never serve it |

In development, to open the app from another device on your network, use the computer's IP address for both (for example `http://192.168.1.20:5173`), add that address to `CORS_ORIGINS`, and restart the backend. The sign-in cookie only works when the frontend and API share a host name, so `localhost:5173` pairs with `localhost:8000`. In production (*Running in production*), everything is on one address, so none of this is needed. To host it online, serve it over HTTPS and set `COOKIE_SECURE=true`.

## Updating the data and retraining

### Logged incidents

1. Staff log a crash on **Report Incident**. It appears in **Records** as *Pending review*, with each model's estimated impact, the corridor's likelihood and the resulting priority. It doesn't affect anything else yet.
2. When the real outcome is known, an admin picks Fatal / Non Fatal Injury / Damage to Property in **Records** and confirms it (*Confirmed*). From then on it counts toward its corridor's severity score right away (unless it's dated before the ranking's 12-month window).
3. The admin clicks **Export for retraining**. The CSV uses the same column names as the MMDA data, and the rows become *Included in training*.
4. Append those rows to the historical dataset and run `python scripts/train_models.py <folder with the raw Excel files>` (see *Model results*). It writes the models, cutoffs, street history and metadata into `backend/models/`. If the new data adds a year, move the split in the script forward (for example train 2023–2024, choose on 2025, test on 2026). Then run `python scripts/build_form_options.py <same folder>`, update the numbers in `frontend/src/data/modelResults.js` from `priority_metadata.yaml`, and restart the API. Keep scikit-learn at the version you trained with and update `requirements.txt` to match.

The models' own estimate is never used as a training label; only confirmed outcomes are, so the models don't learn from their own guesses.

### New MMDA data

The ranking always uses the 12 most recent months in `corridor_monthly`, which currently ends in December 2025. When newer MMDA files arrive, save them as `RAW_Data_QC_<year>.xlsx` and run:

```powershell
python scripts/build_corridor_monthly.py "C:\path\to\folder\with\the\xlsx\files"
```

Then run the regenerated `db/03_corridor_monthly.sql` in pgAdmin. New months are added, and the ranking moves forward automatically. Confirmed incidents keep counting as long as they fall inside the new 12-month window.

## Tests

The tests run against a **separate test database**, so your real data is never touched. Setup and commands are in [`backend/tests/README.md`](backend/tests/README.md) and [`frontend/tests/README.md`](frontend/tests/README.md).

| Suite | Command | Covers |
|---|---|---|
| Backend | `pytest -s` (in `backend`) | Ranking and trends recounted with SQL, the incident flow, sign-in and permissions, predictions and cutoffs; optionally that the models reproduce the reported test-set results exactly and that the API matches the training pipeline |
| Frontend | `npm run test:e2e` (in `frontend`) | The real pages against the real API, end to end |
| Browser | `npm run test:browser` (in `frontend`) | Sign-in and account management clicked through in Chromium |

## Limitations

- **Sign-in is prototype-grade.** Passwords are hashed and sessions are server-side, but there is no email-based password reset (an admin resets it), no two-factor sign-in, and the wrong-password lockout is kept in memory, so it resets when the API restarts. Run it over HTTPS (`COOKIE_SECURE=true`) before putting it on the internet.
- **Location enters only as street history.** The models know how often crashes on a street were fatal in 2022–2023, not the road's design, speed limit or traffic volume. The history is fixed at training time and only updates when the models are retrained.
- **The priority rule is a choice.** The likelihood × impact matrix and the 10 / 10 / 9 split were set by the team; other reasonable splits give nearly the same results, but they are not taken from a standard. Likelihood is relative to the 29 corridors (no traffic volumes are available to compute crash rates), and it only changes as the 12-month window moves.
- **"High" is a weak alert for single fatal crashes.** Precision on High is low (table above), so most High flags are false alarms. The percentages shown are model scores, not real-world probabilities; that's why each model has its own High cutoff (Random Forest flags High from 39.9%). Naive Bayes is judged by its likelihood score rather than a percentage, because its probabilities round to 0% or 100%.
- **Old records keep old estimates.** Incidents logged before the model update show the estimate the first models gave at the time.
- **The ranking looks back, not ahead.** It assumes the worst corridors of the last 12 months stay the worst next month. That held about 9 in 10 times in 2025, but it can't anticipate a sudden change on a corridor. It was tested on one year only.
- **Trend arrows have a hard line.** A corridor just under the 15-point line can flip to Rising with one more confirmed incident, and a Rising arrow on a quiet road can rest on a handful of crashes. The tooltip and Map popup show the actual numbers behind each arrow.
- **The injury weight is an assumption.** The fatal weight (81) comes from Metro Manila crash costs, but the MMDA data doesn't separate serious from minor injuries, so injury crashes get an assumed 5. Injury weights from 3 to 17.2 give the same top 10, but corridors near the tier boundaries could move. The crash costs are from 2003; the ratio, not the peso amount, is what matters.
- **The data currently ends in December 2025,** so the ranking is a forecast for January 2026 until newer MMDA data is loaded.
- **A confirmed incident could be counted twice** if the same crash later appears in a newer MMDA file.
- **Map positions are approximate,** placed by hand along each road. Only the 29 busiest corridors are ranked (about 74% of crashes); crashes with an unknown street are left out.
- **The priority label is a proxy** for outcome severity (see above). The data can't separate minor from serious injuries.
- **Scope:** per the thesis, this is a prototype and is not intended for deployment in live emergency response.

## Troubleshooting

| Problem | Fix |
|---|---|
| `ModuleNotFoundError: No module named 'psycopg'` | `DATABASE_URL` must start with `postgresql+psycopg2://`, not `postgresql://` |
| `Could not import module "main"` | Run `uvicorn app.main:app …` from the `backend` folder |
| `Not Found` at `/risk-areas` | The path is `/api/risk-areas` |
| `start.bat` says the frontend isn't built | Run `deploy\build.bat` first |
| `build.bat` fails with `EPERM` or "operation not permitted" | Stop `npm run dev` (and any editor terminal using `frontend`) first, then run it again |
| `http://localhost:8000` shows `{"status":"ok"…}` instead of the app | The frontend isn't built (`deploy\build.bat`), or `FRONTEND_DIST` points elsewhere. Restart the server after building |
| `No monthly corridor data. Run backend/db/03_corridor_monthly.sql` | Run that script in pgAdmin, connected to `qc_road_safety` |
| `relation "corridor_monthly" does not exist` | Run `backend/db/03_corridor_monthly.sql` in pgAdmin, connected to `qc_road_safety` |
| `column incidents.svm_priority does not exist` | Run `backend/db/04_model_estimates.sql` in pgAdmin, connected to `qc_road_safety` |
| Page says "Couldn't load data from the server" | Backend isn't running, `VITE_API_URL` is wrong, or the page's address isn't in `CORS_ORIGINS` |
| Warnings or errors loading the models | Install the pinned version: `pip install -r requirements.txt` (scikit-learn 1.6.1) |
| `permission denied for schema public` | Run `GRANT ALL ON SCHEMA public TO csrp2_app;` while connected to `qc_road_safety` |
| PowerShell says scripts are disabled | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once |
| Signed out right after signing in, or every page says "Please sign in" | Open the app and API on the same host name: `localhost:5173` with `localhost:8000`, not `127.0.0.1` with `localhost`. If you set `VITE_API_URL`, it must use the same host name too |
| `relation "user_sessions" does not exist` or `column users.must_change_password does not exist` | Run `backend/db/05_auth.sql` in pgAdmin, connected to `qc_road_safety` |
| Forgot the admin password | From `backend`, run `python scripts/create_admin.py` with the same email to set a new one |
| `venv` or `.env` disappeared after unzipping files | Unzipping over a folder can replace it. Recreate the venv, `copy .env.example .env`, and re-enter your password |
