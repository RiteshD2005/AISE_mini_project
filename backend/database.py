"""Small SQLite data layer for projects, requirements, and audit history."""

from contextlib import contextmanager
from pathlib import Path
import sqlite3

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "database" / "requirements.db"


@contextmanager
def get_connection():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    with get_connection() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS projects (
                project_id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS requirements (
                requirement_id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                description TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'Unanalyzed',
                priority TEXT NOT NULL DEFAULT 'Unassigned',
                importance TEXT NOT NULL DEFAULT 'Unassigned',
                ambiguity_status TEXT NOT NULL DEFAULT 'Not analyzed',
                ambiguity_explanation TEXT NOT NULL DEFAULT '',
                recommendations TEXT NOT NULL DEFAULT '[]',
                improved_requirement TEXT NOT NULL DEFAULT '',
                analysis_explanation TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now')),
                FOREIGN KEY(project_id) REFERENCES projects(project_id) ON DELETE CASCADE
            );
            CREATE TABLE IF NOT EXISTS requirement_history (
                history_id INTEGER PRIMARY KEY AUTOINCREMENT,
                requirement_id INTEGER NOT NULL,
                old_description TEXT NOT NULL,
                new_description TEXT NOT NULL,
                changed_at TEXT NOT NULL DEFAULT (datetime('now')),
                FOREIGN KEY(requirement_id) REFERENCES requirements(requirement_id) ON DELETE CASCADE
            );
            CREATE INDEX IF NOT EXISTS idx_requirements_project ON requirements(project_id);
            CREATE INDEX IF NOT EXISTS idx_requirements_category ON requirements(category);
            CREATE INDEX IF NOT EXISTS idx_requirements_priority ON requirements(priority);
            CREATE INDEX IF NOT EXISTS idx_history_requirement ON requirement_history(requirement_id);
        """)
        # Migrate databases created by an earlier version of the mini-project.
        columns = {row["name"] for row in conn.execute("PRAGMA table_info(requirements)")}
        for name, sql_type, default in [
            ("importance", "TEXT", "'Unassigned'"),
            ("recommendations", "TEXT", "'[]'"),
            ("analysis_explanation", "TEXT", "''"),
        ]:
            if name not in columns:
                conn.execute(f"ALTER TABLE requirements ADD COLUMN {name} {sql_type} NOT NULL DEFAULT {default}")
        if conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0] == 0:
            cursor = conn.execute(
                "INSERT INTO projects (project_name, description) VALUES (?, ?)",
                ("Campus Connect (Sample)", "A clearly marked demo project to explore requirement analysis."),
            )
            project_id = cursor.lastrowid
            samples = [
                (project_id, "Account registration", "Users should be able to create an account using their university email address."),
                (project_id, "Accessible course search", "The course search page must be usable with a keyboard and a screen reader."),
                (project_id, "Fast timetable loading", "The timetable should load quickly, even when many students are checking it."),
            ]
            conn.executemany("INSERT INTO requirements (project_id, title, description) VALUES (?, ?, ?)", samples)


def row_dict(row):
    return dict(row) if row else None
