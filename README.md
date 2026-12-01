# AI-Powered Software Requirement Analysis and Prioritization System

Reqwise is a locally run, full-stack Software Engineering mini-project. It helps a team keep project requirements together, ask Gemini to inspect each requirement, and record classification, MoSCoW priority, ambiguity findings, recommendations, and an improved version. The API key stays on the Python backend.

## Features

- Dashboard counts and visual summaries for projects, requirement categories, MoSCoW priorities, and high-importance work.
- Project create, edit, list, and delete. Deleting a project also deletes its requirements and history.
- Gemini analysis of one requirement or a batch of up to ten, returning structured JSON with classification, explanation, priority, importance, ambiguity status and notes, recommendations, and improved wording.
- Results are reviewed before saving. Without a configured key, the API reports setup instructions and does not claim analysis succeeded.
- Requirement list with search and project/category/priority filters; detail, edit, delete, and history actions.
- Description edits are recorded with the old and updated description and timestamp. IDs are displayed as `REQ-0001` and stored as SQLite integer primary keys.
- CSV export containing requirement ID, project, title, original description, category, priority, ambiguity status, and improved requirement.
- A clearly marked `Campus Connect (Sample)` project with three ordinary, unanalyzed example requirements is created on the first run. These are sample inputs, not AI results.

## Architecture

```text
React + Vite (browser, port 5173)
        │ fetch / JSON REST
        ▼
Flask + Flask-CORS (port 5000)
   ├── ai_analyzer.py ── HTTPS Gemini generateContent API
   └── database.py ──── Python sqlite3 ── backend/database/requirements.db
```

The frontend is plain React and custom CSS; charts are drawn with CSS/SVG. The Flask app validates user inputs and validates Gemini's structured output before it can be saved. SQLite access uses parameterized statements and foreign keys. `backend/.env` is read only by Python and is ignored by Git.

## Database schema

- `projects`: `project_id` (primary key), `project_name`, `description`, `created_at`.
- `requirements`: `requirement_id` (primary key), `project_id` (foreign key), `title`, `description`, `category`, `priority`, `importance`, `ambiguity_status`, `ambiguity_explanation`, `recommendations`, `improved_requirement`, `analysis_explanation`, `created_at`, `updated_at`.
- `requirement_history`: `history_id` (primary key), `requirement_id` (foreign key), `old_description`, `new_description`, `changed_at`.

The database and tables are created on backend startup. Foreign-key cascades keep project deletion and requirement deletion consistent.

## REST API

All routes are prefixed with `/api`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/health` | API status and Gemini-key configuration status |
| GET | `/dashboard` | Dashboard counts, category/priority totals, recent activity |
| GET, POST | `/projects` | List projects / create a project |
| PUT, DELETE | `/projects/<id>` | Edit / delete a project |
| GET | `/requirements` | List; optional `search`, `project_id`, `category`, `priority` filters |
| POST | `/analyze` | Analyze one requirement or `{ "requirements": [...] }` |
| POST | `/requirements` | Save a requirement, optionally with validated `analysis` |
| GET, PUT, DELETE | `/requirements/<id>` | View / edit / delete a requirement |
| GET | `/requirements/<id>/history` | List description changes |
| GET | `/reports/requirements.csv` | Download a CSV export |

Success responses use normal `200`, `201`, or `204` statuses. Validation issues return `400`; missing records return `404`; missing/failed Gemini configuration or upstream errors return a clear `503` message.

## Install and run in VS Code (Windows PowerShell)

Install Python 3.10+ and Node.js 20.19+ (or 22.12+) first. Open this folder in VS Code, then use two integrated terminals.

### 1. Backend

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Open `backend/.env`, replace `your_gemini_api_key_here` with an API key from [Google AI Studio](https://aistudio.google.com/app/apikey), then start Flask:

```powershell
python app.py
```

The API listens at `http://127.0.0.1:5000`. `GEMINI_MODEL` defaults to `gemini-3.8-flash` and can be changed in `.env` if you want another model available to your Gemini API project. The key is sent in a server-side request header and is never added to the frontend.

If no key is available, leave the example value in `.env` (or do not create `.env`). All non-AI features remain usable; Analyze displays an explicit configuration error.

### 2. Frontend

In a second terminal, from the repository root:

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL Vite prints, usually `http://localhost:5173`. The Vite page calls Flask at `http://127.0.0.1:5000/api`. Stop either server with `Ctrl+C`.

## Demonstration flow

1. Open **Projects** and create a project (or use the sample project).
2. Open **Requirement analyzer**, select the project, and enter a title and detailed requirement.
3. Choose **Analyze requirement**. A configured Gemini API key is required for real AI output. Review the structured analysis and improved version.
4. Choose **Save to project** and find the new record in **All requirements**.
5. Open the record, use **Edit requirement**, and change its description. Open **History** to see the old text, new text, and timestamp.
6. Open **Reports** and choose **Download CSV**.

To run the local API smoke checks from the backend terminal (these use a temporary database and a test-only Gemini response, so they need no API key):

```powershell
python -m unittest test_api_flow.py -v
```

## Project structure

```text
backend/
  app.py              Flask routes and app configuration
  database.py         SQLite schema and connection helper
  ai_analyzer.py      Gemini REST integration, prompt, and response validation
  requirements.txt    Python dependencies
  .env.example        Safe environment-variable template
  database/           SQLite file is generated here
frontend/
  src/App.jsx         Pages, components, app state, forms, and interactions
  src/services/api.js Fetch helper and API endpoint wrappers
  src/styles.css      Responsive custom visual system
  src/main.jsx        React entry point
  package.json        Vite scripts and React dependencies
README.md
```

## Notes

- No authentication or hosted services are included; this is intended for local demonstration.
- The first-run seed runs only when the project table is empty. It never seeds categories, priorities, or purported AI analysis.
- Gemini requests need internet access. API quota, key, and model-access errors are reported in the UI.
- The CSV export includes unanalyzed sample requirements with `Unanalyzed` / `Unassigned` values so the report reflects stored data accurately.
