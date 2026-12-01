"""Flask REST API for the AI Requirement Analysis and Prioritization System."""

import json
import os
from pathlib import Path

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS

from ai_analyzer import AnalysisError, analyze_requirement
from database import get_connection, init_db, row_dict

load_dotenv(Path(__file__).with_name(".env"))
app = Flask(__name__)
CORS(app, resources={r"/api/*": {"origins": ["http://localhost:5173", "http://127.0.0.1:5173"]}})
app.config["MAX_CONTENT_LENGTH"] = 1 * 1024 * 1024
init_db()


def error(message, status=400):
    return jsonify({"error": message}), status


def body_data():
    """Return a JSON object or an empty object for invalid JSON/payload shapes."""
    payload = request.get_json(silent=True)
    return payload if isinstance(payload, dict) else {}


def required_text(data, field, label, max_length):
    value = data.get(field)
    if not isinstance(value, str) or not value.strip():
        return None, f"{label} is required."
    if len(value.strip()) > max_length:
        return None, f"{label} must be {max_length} characters or fewer."
    return value.strip(), None


def attach_project(row):
    item = row_dict(row)
    if item:
        item["recommendations"] = json.loads(item.get("recommendations") or "[]")
    return item


@app.get("/api/health")
def health():
    key = os.getenv("GEMINI_API_KEY", "").strip()
    return jsonify({"status": "ok", "gemini_configured": bool(key and key != "your_gemini_api_key_here")})


@app.get("/api/dashboard")
def dashboard():
    with get_connection() as conn:
        projects = conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
        total = conn.execute("SELECT COUNT(*) FROM requirements").fetchone()[0]
        categories = {r["category"]: r["count"] for r in conn.execute("SELECT category, COUNT(*) AS count FROM requirements GROUP BY category")}
        priorities = {r["priority"]: r["count"] for r in conn.execute("SELECT priority, COUNT(*) AS count FROM requirements GROUP BY priority")}
        high = conn.execute("SELECT COUNT(*) FROM requirements WHERE importance IN ('Critical', 'High')").fetchone()[0]
        recent = conn.execute("SELECT r.*, p.project_name FROM requirements r JOIN projects p USING(project_id) ORDER BY r.updated_at DESC, r.requirement_id DESC LIMIT 6").fetchall()
    return jsonify({"total_projects": projects, "total_requirements": total,
                    "functional_requirements": categories.get("Functional", 0),
                    "non_functional_requirements": categories.get("Non-Functional", 0),
                    "high_priority_requirements": high, "categories": categories,
                    "priorities": priorities, "recent_activity": [attach_project(r) for r in recent]})


@app.get("/api/projects")
def list_projects():
    with get_connection() as conn:
        rows = conn.execute("SELECT p.*, COUNT(r.requirement_id) AS requirement_count FROM projects p LEFT JOIN requirements r USING(project_id) GROUP BY p.project_id ORDER BY p.created_at DESC").fetchall()
    return jsonify([row_dict(r) for r in rows])


@app.post("/api/projects")
def create_project():
    data = body_data()
    name, issue = required_text(data, "project_name", "Project name", 120)
    if issue: return error(issue)
    description = data.get("description", "")
    if not isinstance(description, str) or len(description) > 2000: return error("Description must be 2,000 characters or fewer.")
    with get_connection() as conn:
        cur = conn.execute("INSERT INTO projects(project_name, description) VALUES (?, ?)", (name, description.strip()))
        row = conn.execute("SELECT * FROM projects WHERE project_id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(row_dict(row)), 201


@app.put("/api/projects/<int:project_id>")
def update_project(project_id):
    data = body_data()
    name, issue = required_text(data, "project_name", "Project name", 120)
    if issue: return error(issue)
    description = data.get("description", "")
    if not isinstance(description, str) or len(description) > 2000: return error("Description must be 2,000 characters or fewer.")
    with get_connection() as conn:
        cur = conn.execute("UPDATE projects SET project_name = ?, description = ? WHERE project_id = ?", (name, description.strip(), project_id))
        row = conn.execute("SELECT * FROM projects WHERE project_id = ?", (project_id,)).fetchone()
    return (jsonify(row_dict(row)), 200) if cur.rowcount else error("Project not found.", 404)


@app.delete("/api/projects/<int:project_id>")
def delete_project(project_id):
    with get_connection() as conn:
        cur = conn.execute("DELETE FROM projects WHERE project_id = ?", (project_id,))
    return ("", 204) if cur.rowcount else error("Project not found.", 404)


@app.get("/api/requirements")
def list_requirements():
    clauses, values = [], []
    for key, column in [("project_id", "r.project_id"), ("category", "r.category"), ("priority", "r.priority")]:
        value = request.args.get(key, "").strip()
        if value:
            clauses.append(f"{column} = ?"); values.append(value)
    search = request.args.get("search", "").strip()
    if search:
        clauses.append("(r.title LIKE ? OR r.description LIKE ? OR CAST(r.requirement_id AS TEXT) LIKE ?)")
        values.extend([f"%{search}%"] * 3)
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    with get_connection() as conn:
        rows = conn.execute(f"SELECT r.*, p.project_name FROM requirements r JOIN projects p USING(project_id){where} ORDER BY r.updated_at DESC, r.requirement_id DESC", values).fetchall()
    return jsonify([attach_project(r) for r in rows])


@app.post("/api/analyze")
def analyze():
    data = body_data()
    items = data.get("requirements")
    if items is None: items = [data]
    if not isinstance(items, list) or not 1 <= len(items) <= 10: return error("Analyze between 1 and 10 requirements at a time.")
    results = []
    for index, item in enumerate(items):
        if not isinstance(item, dict): return error(f"Requirement {index + 1} must be an object.")
        title, issue = required_text(item, "title", f"Requirement {index + 1} title", 160)
        if issue: return error(issue)
        description, issue = required_text(item, "description", f"Requirement {index + 1} description", 5000)
        if issue: return error(issue)
        try:
            results.append({"title": title, "description": description, "analysis": analyze_requirement(title, description)})
        except AnalysisError as exc:
            return error(str(exc), 503)
    return jsonify({"results": results})


@app.post("/api/requirements")
def create_requirement():
    data = body_data()
    try: project_id = int(data.get("project_id"))
    except (TypeError, ValueError): return error("Choose a project.")
    title, issue = required_text(data, "title", "Requirement title", 160)
    if issue: return error(issue)
    description, issue = required_text(data, "description", "Requirement description", 5000)
    if issue: return error(issue)
    analysis = data.get("analysis")
    if analysis is not None:
        try:
            from ai_analyzer import validate_analysis
            validate_analysis(analysis)
        except AnalysisError as exc: return error(str(exc))
    else: analysis = {}
    with get_connection() as conn:
        if not conn.execute("SELECT 1 FROM projects WHERE project_id = ?", (project_id,)).fetchone(): return error("Project not found.", 404)
        cur = conn.execute("""INSERT INTO requirements
            (project_id, title, description, category, priority, importance, ambiguity_status,
             ambiguity_explanation, recommendations, improved_requirement, analysis_explanation)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (project_id, title, description, analysis.get("category", "Unanalyzed"), analysis.get("priority", "Unassigned"),
             analysis.get("importance", "Unassigned"), analysis.get("ambiguity_status", "Not analyzed"),
             analysis.get("ambiguity_explanation", ""), json.dumps(analysis.get("recommendations", [])),
             analysis.get("improved_requirement", ""),
             f"{analysis.get('classification_explanation', '')} {analysis.get('priority_reasoning', '')}".strip()))
        row = conn.execute("SELECT r.*, p.project_name FROM requirements r JOIN projects p USING(project_id) WHERE requirement_id = ?", (cur.lastrowid,)).fetchone()
    return jsonify(attach_project(row)), 201


@app.get("/api/requirements/<int:requirement_id>")
def get_requirement(requirement_id):
    with get_connection() as conn:
        row = conn.execute("SELECT r.*, p.project_name FROM requirements r JOIN projects p USING(project_id) WHERE requirement_id = ?", (requirement_id,)).fetchone()
    return (jsonify(attach_project(row)), 200) if row else error("Requirement not found.", 404)


@app.put("/api/requirements/<int:requirement_id>")
def update_requirement(requirement_id):
    data = body_data()
    title, issue = required_text(data, "title", "Requirement title", 160)
    if issue: return error(issue)
    description, issue = required_text(data, "description", "Requirement description", 5000)
    if issue: return error(issue)
    try: project_id = int(data.get("project_id"))
    except (TypeError, ValueError): return error("Choose a project.")
    with get_connection() as conn:
        existing = conn.execute("SELECT * FROM requirements WHERE requirement_id = ?", (requirement_id,)).fetchone()
        if not existing: return error("Requirement not found.", 404)
        if not conn.execute("SELECT 1 FROM projects WHERE project_id = ?", (project_id,)).fetchone(): return error("Project not found.", 404)
        if existing["description"] != description:
            conn.execute("INSERT INTO requirement_history(requirement_id, old_description, new_description) VALUES (?, ?, ?)", (requirement_id, existing["description"], description))
        conn.execute("UPDATE requirements SET project_id = ?, title = ?, description = ?, updated_at = datetime('now') WHERE requirement_id = ?", (project_id, title, description, requirement_id))
        row = conn.execute("SELECT r.*, p.project_name FROM requirements r JOIN projects p USING(project_id) WHERE requirement_id = ?", (requirement_id,)).fetchone()
    return jsonify(attach_project(row))


@app.delete("/api/requirements/<int:requirement_id>")
def delete_requirement(requirement_id):
    with get_connection() as conn: cur = conn.execute("DELETE FROM requirements WHERE requirement_id = ?", (requirement_id,))
    return ("", 204) if cur.rowcount else error("Requirement not found.", 404)


@app.get("/api/requirements/<int:requirement_id>/history")
def requirement_history(requirement_id):
    with get_connection() as conn:
        if not conn.execute("SELECT 1 FROM requirements WHERE requirement_id = ?", (requirement_id,)).fetchone(): return error("Requirement not found.", 404)
        rows = conn.execute("SELECT * FROM requirement_history WHERE requirement_id = ? ORDER BY changed_at DESC, history_id DESC", (requirement_id,)).fetchall()
    return jsonify([row_dict(r) for r in rows])


@app.get("/api/reports/requirements.csv")
def export_csv():
    import csv
    import io
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Requirement ID", "Project", "Title", "Description", "Category", "Priority", "Ambiguity status", "Improved requirement"])
    with get_connection() as conn:
        rows = conn.execute("SELECT r.*, p.project_name FROM requirements r JOIN projects p USING(project_id) ORDER BY r.requirement_id").fetchall()
    for r in rows:
        writer.writerow([f"REQ-{r['requirement_id']:04d}", r["project_name"], r["title"], r["description"], r["category"], r["priority"], r["ambiguity_status"], r["improved_requirement"]])
    from flask import Response
    return Response("\ufeff" + output.getvalue(), mimetype="text/csv; charset=utf-8", headers={"Content-Disposition": "attachment; filename=requirement-analysis-report.csv"})


@app.errorhandler(413)
def too_large(_): return error("Request body is too large.", 413)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=int(os.getenv("FLASK_PORT", "5000")), debug=os.getenv("FLASK_DEBUG", "true").lower() == "true")
