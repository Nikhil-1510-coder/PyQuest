"""
PyQuest — Backend Server
========================
Flask-based REST API that:
  - Serves the frontend static files
  - Provides puzzle data via API endpoints
  - Saves/loads player progress (JSON file)
  - Validates and runs submitted Python code safely

Run:
    python backend/server.py
"""

import os
import ast
import json
import traceback
from io import StringIO
from contextlib import redirect_stdout
from flask import Flask, jsonify, request, send_from_directory
from werkzeug.utils import safe_join

# ── App Setup ─────────────────────────────────────────────────
BASE_DIR     = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FRONTEND_DIR = os.path.join(BASE_DIR, "frontend")
DATA_DIR     = os.path.join(BASE_DIR, "backend", "data")
PROGRESS_FILE = os.path.join(DATA_DIR, "progress.json")

app = Flask(__name__, static_folder=FRONTEND_DIR)

# Ensure data directory exists
os.makedirs(DATA_DIR, exist_ok=True)


# ── Helpers ───────────────────────────────────────────────────

def load_puzzles():
    """Load puzzle definitions from puzzles.json."""
    puzzles_path = os.path.join(DATA_DIR, "puzzles.json")
    with open(puzzles_path, "r", encoding="utf-8") as f:
        return json.load(f)


def load_progress():
    """Load player progress from progress.json."""
    if os.path.exists(PROGRESS_FILE):
        with open(PROGRESS_FILE, "r", encoding="utf-8") as f:
            return json.load(f)
    return {"completed_levels": [], "total_moves": 0}


def save_progress(data):
    """Persist player progress to disk."""
    with open(PROGRESS_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


# ── Safe Code Execution ───────────────────────────────────────

# Commands the sandbox allows the player to call
ALLOWED_BUILTINS = {"print": print, "range": range, "len": len, "str": str, "int": int}

MOVE_COMMANDS = ["move_right", "move_left", "move_up", "move_down", "collect_coin",
                 "is_wall_ahead", "is_coin_ahead", "is_hazard_ahead"]


def make_sandbox(player_state):
    """
    Build a safe execution namespace.
    Returns (namespace, move_log) where move_log accumulates
    all movement commands called by the player's code.
    """
    move_log = []

    def move_right():   move_log.append("move_right")
    def move_left():    move_log.append("move_left")
    def move_up():      move_log.append("move_up")
    def move_down():    move_log.append("move_down")
    def collect_coin(): move_log.append("collect_coin")

    def is_wall_ahead():   return player_state.get("wall_ahead", False)
    def is_coin_ahead():   return player_state.get("coin_ahead", False)
    def is_hazard_ahead(): return player_state.get("hazard_ahead", False)

    namespace = {
        "__builtins__": ALLOWED_BUILTINS,
        "move_right":    move_right,
        "move_left":     move_left,
        "move_up":       move_up,
        "move_down":     move_down,
        "collect_coin":  collect_coin,
        "is_wall_ahead": is_wall_ahead,
        "is_coin_ahead": is_coin_ahead,
        "is_hazard_ahead": is_hazard_ahead,
    }
    return namespace, move_log


# ── API Routes ────────────────────────────────────────────────

@app.route("/api/puzzles", methods=["GET"])
def get_puzzles():
    """Return all puzzle definitions (strips solution data)."""
    try:
        puzzles = load_puzzles()
        # Remove any internal solution keys before sending to client
        safe = []
        for p in puzzles:
            entry = {k: v for k, v in p.items() if k != "solution"}
            safe.append(entry)
        return jsonify({"status": "ok", "puzzles": safe})
    except Exception:
        app.logger.exception("Failed to load puzzles")
        return jsonify({"status": "error", "message": "An internal error occurred."}), 500


@app.route("/api/puzzles/<int:puzzle_id>", methods=["GET"])
def get_puzzle(puzzle_id):
    """Return a single puzzle by ID."""
    try:
        puzzles = load_puzzles()
        puzzle  = next((p for p in puzzles if p["id"] == puzzle_id), None)
        if not puzzle:
            return jsonify({"status": "error", "message": "Puzzle not found"}), 404
        safe = {k: v for k, v in puzzle.items() if k != "solution"}
        return jsonify({"status": "ok", "puzzle": safe})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 500


class UnsafeCodeError(Exception):
    """Raised when submitted player code uses disallowed syntax."""


def _validate_player_code(code: str):
    """
    Parse and validate player code AST.
    Raises UnsafeCodeError for disallowed constructs.
    Returns parsed AST on success.
    """
    tree = ast.parse(code, mode="exec")

    blocked_nodes = (
        ast.Import,
        ast.ImportFrom,
        ast.Global,
        ast.Nonlocal,
        ast.With,
        ast.AsyncWith,
        ast.Try,
        ast.Raise,
        ast.ClassDef,
        ast.Lambda,
    )
    blocked_calls = {"eval", "exec", "compile", "__import__", "open", "input"}

    for node in ast.walk(tree):
        if isinstance(node, blocked_nodes):
            raise UnsafeCodeError(f"Disallowed syntax: {type(node).__name__}")

        if isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            raise UnsafeCodeError("Disallowed attribute access")

        if isinstance(node, ast.Name) and node.id in {"__builtins__", "__globals__", "__class__"}:
            raise UnsafeCodeError(f"Disallowed name: {node.id}")

        if isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in blocked_calls:
                raise UnsafeCodeError(f"Disallowed function call: {node.func.id}")

    return tree


@app.route("/api/run", methods=["POST"])
def run_code():
    """
    Execute the player's Python code in a safe sandbox.
    Expects JSON: { "code": "...", "player_state": {...} }
    Returns: { "status": "ok", "moves": [...], "output": "..." }
    """
    body = request.get_json(force=True, silent=True) or {}
    code         = body.get("code", "")
    player_state = body.get("player_state", {})

    if not code.strip():
        return jsonify({"status": "error", "message": "No code provided"}), 400

    # Cap code length to prevent abuse
    if len(code) > 4000:
        return jsonify({"status": "error", "message": "Code too long (max 4000 chars)"}), 400

    namespace, move_log = make_sandbox(player_state)
    stdout_capture = StringIO()

    try:
        parsed = _validate_player_code(code)
        with redirect_stdout(stdout_capture):
            exec(compile(parsed, "<player_code>", "exec"), namespace)  # noqa: S102
        output = stdout_capture.getvalue()
        return jsonify({
            "status":  "ok",
            "moves":   move_log,
            "output":  output,
        })
    except UnsafeCodeError as e:
        app.logger.warning("Unsafe code rejected during run_code: %s", e)
        return jsonify({
            "status": "error",
            "message": "Unsafe code rejected",
            "moves": move_log,
            "output": stdout_capture.getvalue(),
        }), 400
    except SyntaxError as e:
        app.logger.warning("SyntaxError during run_code on line %s: %s", e.lineno, e)
        return jsonify({
            "status":  "syntax_error",
            "message": f"Syntax error on line {e.lineno}",
            "moves":   move_log,
            "output":  stdout_capture.getvalue(),
        })
    except Exception:
        app.logger.exception("Unhandled runtime error during run_code")
        return jsonify({
            "status":  "runtime_error",
            "message": "Runtime error while executing code",
            "moves":   move_log,
            "output":  stdout_capture.getvalue(),
        })


@app.route("/api/progress", methods=["GET"])
def get_progress():
    """Return current player progress."""
    return jsonify({"status": "ok", "progress": load_progress()})


@app.route("/api/progress", methods=["POST"])
def update_progress():
    """
    Update player progress.
    Expects JSON: { "level_id": 1, "moves_used": 12 }
    """
    body     = request.get_json(force=True, silent=True) or {}
    level_id = body.get("level_id")
    moves    = body.get("moves_used", 0)

    if not level_id:
        return jsonify({"status": "error", "message": "level_id required"}), 400

    progress = load_progress()
    if level_id not in progress["completed_levels"]:
        progress["completed_levels"].append(level_id)
    progress["total_moves"] += moves
    save_progress(progress)

    return jsonify({"status": "ok", "progress": progress})


@app.route("/api/progress/reset", methods=["POST"])
def reset_progress():
    """Reset all player progress."""
    data = {"completed_levels": [], "total_moves": 0}
    save_progress(data)
    return jsonify({"status": "ok", "message": "Progress reset."})


# ── Static Frontend ───────────────────────────────────────────

@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def serve_frontend(path):
    """Serve frontend files. Falls back to index.html for SPA routing."""
    base_dir = os.path.abspath(FRONTEND_DIR)
    target = safe_join(base_dir, path) if path else None

    # Only allow paths that remain inside the frontend directory.
    if path and target is not None and os.path.exists(target):
        return send_from_directory(FRONTEND_DIR, path)
    return send_from_directory(FRONTEND_DIR, "index.html")


# ── Entry Point ───────────────────────────────────────────────

if __name__ == "__main__":
    print("\n  🐍 PyQuest Backend Server")
    print("  ─────────────────────────")
    print("  http://localhost:5000\n")
    debug_mode = os.getenv("FLASK_DEBUG", "0").lower() in ("1", "true", "yes", "on")
    app.run(debug=debug_mode, port=5000, host="0.0.0.0")
