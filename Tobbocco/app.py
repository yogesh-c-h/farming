import json
import mimetypes
import os
import secrets
import sqlite3
import uuid
from datetime import datetime, timezone
from functools import wraps
from pathlib import Path

from flask import (
    Flask,
    g,
    jsonify,
    render_template,
    request,
    send_file,
    session,
)
from werkzeug.security import check_password_hash, generate_password_hash
from werkzeug.utils import secure_filename

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "tobacco_farm.db"
SECRET_PATH = DATA_DIR / ".secret_key"

ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".pdf"}
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

EXPENSE_CATEGORIES = {
    "Labour Charges",
    "Fertilizers",
    "Pesticides",
    "Seeds / Nursery",
    "Tractor Charges",
    "Irrigation / Water",
    "Electricity",
    "Fuel / Transport",
    "Equipment",
    "Curing / Drying",
    "Other Expenses",
}
PAYMENT_METHODS = {"Cash", "UPI", "Bank"}
SEASON_STATUSES = {"Active", "Completed", "Planned"}


def load_or_create_secret() -> str:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    if SECRET_PATH.exists():
        return SECRET_PATH.read_text(encoding="utf-8").strip()
    key = secrets.token_hex(32)
    SECRET_PATH.write_text(key, encoding="utf-8")
    return key


def create_app(db_path: Path | None = None, upload_dir: Path | None = None) -> Flask:
    app = Flask(__name__, template_folder="templates", static_folder="static")
    app.config["SECRET_KEY"] = load_or_create_secret()
    app.config["DB_PATH"] = str(db_path or DB_PATH)
    app.config["UPLOAD_DIR"] = str(upload_dir or UPLOAD_DIR)
    app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_BYTES
    app.config["SESSION_COOKIE_HTTPONLY"] = True
    app.config["SESSION_COOKIE_SAMESITE"] = "Lax"

    Path(app.config["DB_PATH"]).parent.mkdir(parents=True, exist_ok=True)
    Path(app.config["UPLOAD_DIR"]).mkdir(parents=True, exist_ok=True)

    init_db(app.config["DB_PATH"])
    register_routes(app)
    return app


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def get_db(app: Flask) -> sqlite3.Connection:
    if "db" not in g:
        conn = sqlite3.connect(app.config["DB_PATH"])
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        g.db = conn
    return g.db


def init_db(db_path: str) -> None:
    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            email TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS profiles (
            id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
            full_name TEXT NOT NULL DEFAULT '',
            email TEXT NOT NULL DEFAULT '',
            phone TEXT DEFAULT '',
            village TEXT DEFAULT '',
            district TEXT DEFAULT '',
            preferred_language TEXT NOT NULL DEFAULT 'te',
            is_sample_seeded INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS farms (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            location TEXT DEFAULT '',
            area_acres REAL NOT NULL DEFAULT 1,
            soil_type TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            is_sample INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS seasons (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            start_date TEXT NOT NULL,
            end_date TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Active',
            notes TEXT DEFAULT '',
            is_sample INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expenses (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            farm_id TEXT REFERENCES farms(id) ON DELETE SET NULL,
            season_id TEXT REFERENCES seasons(id) ON DELETE SET NULL,
            expense_date TEXT NOT NULL,
            category TEXT NOT NULL,
            description TEXT NOT NULL DEFAULT '',
            amount REAL NOT NULL DEFAULT 0,
            quantity TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            is_sample INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS labour_entries (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            farm_id TEXT REFERENCES farms(id) ON DELETE SET NULL,
            season_id TEXT REFERENCES seasons(id) ON DELETE SET NULL,
            worker_name TEXT NOT NULL,
            work_date TEXT NOT NULL,
            work_type TEXT NOT NULL DEFAULT '',
            working_days REAL NOT NULL DEFAULT 1,
            daily_wage REAL NOT NULL DEFAULT 0,
            total_wage REAL NOT NULL DEFAULT 0,
            payment_status TEXT NOT NULL DEFAULT 'Unpaid',
            paid_date TEXT DEFAULT '',
            payment_method TEXT DEFAULT 'Cash',
            notes TEXT DEFAULT '',
            linked_expense_id TEXT REFERENCES expenses(id) ON DELETE SET NULL,
            is_sample INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS labour_payments (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            labour_entry_id TEXT NOT NULL REFERENCES labour_entries(id) ON DELETE CASCADE,
            payment_date TEXT NOT NULL,
            amount REAL NOT NULL DEFAULT 0,
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            notes TEXT DEFAULT '',
            is_sample INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS productions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            farm_id TEXT REFERENCES farms(id) ON DELETE SET NULL,
            season_id TEXT REFERENCES seasons(id) ON DELETE SET NULL,
            farm_name_snapshot TEXT DEFAULT '',
            land_area_acres REAL NOT NULL DEFAULT 1,
            planting_date TEXT NOT NULL,
            harvest_date TEXT DEFAULT '',
            harvested_qty_kg REAL NOT NULL DEFAULT 0,
            dry_qty_kg REAL NOT NULL DEFAULT 0,
            grade TEXT NOT NULL DEFAULT 'F1',
            storage_location TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            is_sample INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sales (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            farm_id TEXT REFERENCES farms(id) ON DELETE SET NULL,
            season_id TEXT REFERENCES seasons(id) ON DELETE SET NULL,
            sale_date TEXT NOT NULL,
            buyer_name TEXT NOT NULL,
            quantity_kg REAL NOT NULL DEFAULT 0,
            price_per_kg REAL NOT NULL DEFAULT 0,
            total_amount REAL NOT NULL DEFAULT 0,
            grade TEXT NOT NULL DEFAULT 'F1',
            payment_status TEXT NOT NULL DEFAULT 'Paid',
            payment_method TEXT NOT NULL DEFAULT 'Bank',
            notes TEXT DEFAULT '',
            is_sample INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS receipts (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            expense_id TEXT REFERENCES expenses(id) ON DELETE SET NULL,
            title TEXT NOT NULL DEFAULT '',
            file_name TEXT NOT NULL,
            file_path TEXT NOT NULL,
            file_type TEXT NOT NULL DEFAULT 'image/jpeg',
            file_size INTEGER NOT NULL DEFAULT 0,
            notes TEXT DEFAULT '',
            is_sample INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );
        """
    )
    conn.commit()
    conn.close()


def row_to_dict(row: sqlite3.Row | None) -> dict | None:
    if row is None:
        return None
    d = dict(row)
    for key in ("is_sample", "is_sample_seeded"):
        if key in d:
            d[key] = bool(d[key])
    return d


def rows_to_list(rows: list[sqlite3.Row]) -> list[dict]:
    return [row_to_dict(r) for r in rows]  # type: ignore[misc]


def seed_sample_data(conn: sqlite3.Connection, user_id: str) -> None:
    """Seed realistic Indian FCV Tobacco farming sample data for initial preview."""
    existing = conn.execute(
        "SELECT COUNT(*) FROM farms WHERE user_id = ?", (user_id,)
    ).fetchone()[0]
    if existing > 0:
        return

    now = utc_now()
    farm1_id = str(uuid.uuid4())
    farm2_id = str(uuid.uuid4())
    season1_id = str(uuid.uuid4())
    season2_id = str(uuid.uuid4())

    farms = [
        (farm1_id, user_id, "నల్లరేగడి తూర్పు పొలం (East Black Soil Plot)", "ఒంగోలు / Ongole", 4.5, "Black Cotton Soil", "FCV Virginia Tobacco main barn plot", 1, now, now),
        (farm2_id, user_id, "చెరువు గట్టు పొలం (Tank Bund Plot)", "కందుకూరు / Kandukur", 2.5, "Red Loamy Soil", "Nursery & secondary tobacco plot", 1, now, now),
    ]
    conn.executemany(
        "INSERT INTO farms (id, user_id, name, location, area_acres, soil_type, notes, is_sample, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        farms,
    )

    seasons = [
        (season1_id, user_id, "Rabi 2025-26 (రబీ 2025-26)", "2025-10-15", "2026-04-30", "Active", "Main FCV curing season", 1, now, now),
        (season2_id, user_id, "Rabi 2024-25 (రబీ 2024-25)", "2024-10-10", "2025-04-20", "Completed", "Previous completed season", 1, now, now),
    ]
    conn.executemany(
        "INSERT INTO seasons (id, user_id, name, start_date, end_date, status, notes, is_sample, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        seasons,
    )

    today = datetime.now().strftime("%Y-%m-%d")
    current_ym = datetime.now().strftime("%Y-%m")

    exp_ids = [str(uuid.uuid4()) for _ in range(9)]
    expenses = [
        (exp_ids[0], user_id, farm1_id, season1_id, f"{current_ym}-02", "Seeds / Nursery", "Virginia FCV నారు మొక్కలు (Seedlings 28,000)", 14500, "28,000 Plants", "Healthy nursery trays", "Cash", 1, now, now),
        (exp_ids[1], user_id, farm1_id, season1_id, f"{current_ym}-05", "Tractor Charges", "దుక్కి మరియు బోదెలు వేయడం (Ploughing & Ridging)", 9200, "8 Hours", "Tractor hire", "UPI", 1, now, now),
        (exp_ids[2], user_id, farm1_id, season1_id, f"{current_ym}-10", "Fertilizers", "DAP & Potash ఎరువులు (Sulphate of Potash)", 18600, "12 Bags", "Basal & top dressing", "Bank", 1, now, now),
        (exp_ids[3], user_id, farm1_id, season1_id, f"{current_ym}-14", "Pesticides", "పురుగుమందు స్ప్రే (Imidacloprid & Neem)", 5400, "6 Liters", "Aphid & caterpillar control", "UPI", 1, now, now),
        (exp_ids[4], user_id, farm2_id, season1_id, f"{current_ym}-16", "Irrigation / Water", "బిందు సేద్యం పైపులు & నీరు (Drip Maintenance)", 4800, "1 Set", "Drip lateral repair", "Cash", 1, now, now),
        (exp_ids[5], user_id, farm1_id, season1_id, f"{current_ym}-19", "Curing / Drying", "బ్యారన్ క్యూరింగ్ కోసం కట్టెలు/బొగ్గు (Barn Wood & Coal)", 26500, "4.5 Tons", "2 barn loads curing fuel", "Bank", 1, now, now),
        (exp_ids[6], user_id, farm1_id, season1_id, f"{current_ym}-22", "Electricity", "మోటార్ & బ్యారన్ కరెంట్ బిల్లు (Power Bill)", 3200, "1 Month", "3-phase motor bill", "UPI", 1, now, now),
        (exp_ids[7], user_id, farm2_id, season1_id, today, "Fuel / Transport", "ఆకు రవాణా మరియు డీజిల్ (Leaf Transport & Diesel)", 2800, "30 Liters", "Barn transport", "Cash", 1, now, now),
        (exp_ids[8], user_id, farm1_id, season2_id, "2025-01-18", "Curing / Drying", "గత సీజన్ బ్యారన్ క్యూరింగ్ ఖర్చు (Last Season Barn Curing)", 22000, "3.8 Tons", "Completed season sample", "Bank", 1, now, now),
    ]
    conn.executemany(
        """INSERT INTO expenses (id, user_id, farm_id, season_id, expense_date, category, description, amount, quantity, notes, payment_method, is_sample, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        expenses,
    )

    lab_ids = [str(uuid.uuid4()) for _ in range(4)]
    labour_entries = [
        (lab_ids[0], user_id, farm1_id, season1_id, "రామయ్య & బృందం (Ramaiah Team - 6)", f"{current_ym}-06", "నాట్లు వేయడం (Transplanting)", 3, 2700, 8100, "Paid", f"{current_ym}-07", "Cash", "6 workers x ₹450/day", None, 1, now, now),
        (lab_ids[1], user_id, farm1_id, season1_id, "లక్ష్మి & మహిళా బృందం (Lakshmi Team - 5)", f"{current_ym}-12", "కలుపు తీత & తలలు తుంచడం (Weeding & Topping)", 4, 2000, 8000, "Paid", f"{current_ym}-13", "UPI", "5 workers x ₹400/day", None, 1, now, now),
        (lab_ids[2], user_id, farm1_id, season1_id, "సుబ్బారావు బృందం (Subba Rao Team - 4)", f"{current_ym}-20", "ఆకు కోత & కట్టడం (Harvesting & Stringing)", 3, 2200, 6600, "Unpaid", "", "Cash", "Due after barn unloading", None, 1, now, now),
        (lab_ids[3], user_id, farm2_id, season1_id, "వెంకటేశ్వర్లు (Venkateswarlu - Barn Master)", f"{current_ym}-21", "బ్యారన్ క్యూరింగ్ పర్యవేక్షణ (Barn Curing)", 5, 800, 4000, "Unpaid", "", "UPI", "Barn curing shift", None, 1, now, now),
    ]
    conn.executemany(
        """INSERT INTO labour_entries (id, user_id, farm_id, season_id, worker_name, work_date, work_type, working_days, daily_wage, total_wage, payment_status, paid_date, payment_method, notes, linked_expense_id, is_sample, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        labour_entries,
    )

    labour_payments = [
        (str(uuid.uuid4()), user_id, lab_ids[0], f"{current_ym}-07", 8100, "Cash", "Paid full transplanting wages", 1, now),
        (str(uuid.uuid4()), user_id, lab_ids[1], f"{current_ym}-13", 8000, "UPI", "Paid via PhonePe", 1, now),
    ]
    conn.executemany(
        "INSERT INTO labour_payments (id, user_id, labour_entry_id, payment_date, amount, payment_method, notes, is_sample, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        labour_payments,
    )

    productions = [
        (str(uuid.uuid4()), user_id, farm1_id, season1_id, "నల్లరేగడి తూర్పు పొలం (East Black Soil Plot)", 4.5, f"{current_ym}-01", today, 14200, 2650, "F1", "Main Barn Godown #1", "First 3 pickings cured cleanly", 1, now, now),
        (str(uuid.uuid4()), user_id, farm2_id, season1_id, "చెరువు గట్టు పొలం (Tank Bund Plot)", 2.5, f"{current_ym}-03", today, 7600, 1380, "F2", "Home Store Room", "Good bright leaf quality", 1, now, now),
        (str(uuid.uuid4()), user_id, farm1_id, season2_id, "నల్లరేగడి తూర్పు పొలం (East Black Soil Plot)", 4.5, "2024-10-18", "2025-02-15", 13100, 2400, "F1", "Sold Out", "Previous season yield", 1, now, now),
    ]
    conn.executemany(
        """INSERT INTO productions (id, user_id, farm_id, season_id, farm_name_snapshot, land_area_acres, planting_date, harvest_date, harvested_qty_kg, dry_qty_kg, grade, storage_location, notes, is_sample, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        productions,
    )

    sales = [
        (str(uuid.uuid4()), user_id, farm1_id, season1_id, today, "Tobacco Board Auction Platform - Ongole II", 1450, 268, 388600, "F1", "Paid", "Bank", "29 bales sold in auction", 1, now, now),
        (str(uuid.uuid4()), user_id, farm2_id, season1_id, today, "ITC Leaf Tobacco Division", 680, 245, 166600, "F2", "Pending", "Bank", "Payment expected in 5 working days", 1, now, now),
        (str(uuid.uuid4()), user_id, farm1_id, season2_id, "2025-03-10", "GPI Tobacco Auction", 2400, 232, 556800, "F1", "Paid", "Bank", "Last season full lot cleared", 1, now, now),
    ]
    conn.executemany(
        """INSERT INTO sales (id, user_id, farm_id, season_id, sale_date, buyer_name, quantity_kg, price_per_kg, total_amount, grade, payment_status, payment_method, notes, is_sample, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        sales,
    )

    conn.execute(
        "UPDATE profiles SET is_sample_seeded = 1, updated_at = ? WHERE id = ?",
        (now, user_id),
    )
    conn.commit()


def require_auth(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        user_id = session.get("user_id")
        if not user_id:
            return jsonify({"error": "Authentication required"}), 401
        return fn(*args, **kwargs)

    return wrapper


def parse_float(val, field_name: str, minimum: float | None = None) -> float:
    try:
        num = float(val)
    except (TypeError, ValueError):
        raise ValueError(f"Invalid number for {field_name}")
    if minimum is not None and num < minimum:
        raise ValueError(f"{field_name} must be at least {minimum}")
    return num


def sanitize_fk(conn: sqlite3.Connection, table: str, row_id: str | None, user_id: str) -> str | None:
    if not row_id:
        return None
    row = conn.execute(
        f"SELECT id FROM {table} WHERE id = ? AND user_id = ?", (row_id, user_id)
    ).fetchone()
    return row_id if row else None


def register_routes(app: Flask) -> None:
    @app.teardown_appcontext
    def close_db(exception=None):
        db = g.pop("db", None)
        if db is not None:
            db.close()

    @app.route("/")
    def index():
        return render_template("index.html")

    @app.route("/api/health")
    def health():
        return jsonify({"status": "ok", "mode": "local"})

    # ---------------- Auth Endpoints ----------------
    @app.route("/api/auth/signup", methods=["POST"])
    def signup():
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""
        full_name = (data.get("full_name") or "").strip()
        phone = (data.get("phone") or "").strip()
        village = (data.get("village") or "").strip()
        district = (data.get("district") or "").strip()
        preferred_language = data.get("preferred_language") or "te"
        seed_demo = bool(data.get("seed_demo", False))

        if not email or "@" not in email:
            return jsonify({"error": "Valid email is required"}), 400
        if len(password) < 6:
            return jsonify({"error": "Password must be at least 6 characters"}), 400
        if preferred_language not in ("te", "en"):
            preferred_language = "te"

        conn = get_db(app)
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            return jsonify({"error": "An account with this email already exists"}), 409

        user_id = str(uuid.uuid4())
        now = utc_now()
        conn.execute(
            "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
            (user_id, email, generate_password_hash(password), now),
        )
        conn.execute(
            """INSERT INTO profiles (id, full_name, email, phone, village, district, preferred_language, is_sample_seeded, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)""",
            (user_id, full_name or email.split("@")[0], email, phone, village, district, preferred_language, now, now),
        )
        conn.commit()
        if seed_demo:
            seed_sample_data(conn, user_id)

        session["user_id"] = user_id
        session.permanent = True
        profile = row_to_dict(conn.execute("SELECT * FROM profiles WHERE id = ?", (user_id,)).fetchone())
        return jsonify({"user": {"id": user_id, "email": email}, "profile": profile}), 201

    @app.route("/api/auth/login", methods=["POST"])
    def login():
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""
        conn = get_db(app)
        user = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if not user or not check_password_hash(user["password_hash"], password):
            return jsonify({"error": "Invalid email or password"}), 401
        session["user_id"] = user["id"]
        session.permanent = True
        profile = row_to_dict(conn.execute("SELECT * FROM profiles WHERE id = ?", (user["id"],)).fetchone())
        return jsonify({"user": {"id": user["id"], "email": user["email"]}, "profile": profile})

    @app.route("/api/auth/demo", methods=["POST"])
    def demo_login():
        """Login to a persistent local demo farmer account seeded with sample tobacco farming data."""
        conn = get_db(app)
        demo_email = "demo@tobaccofarm.in"
        user = conn.execute("SELECT * FROM users WHERE email = ?", (demo_email,)).fetchone()
        if not user:
            user_id = str(uuid.uuid4())
            now = utc_now()
            conn.execute(
                "INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (user_id, demo_email, generate_password_hash("demo1234"), now),
            )
            conn.execute(
                """INSERT INTO profiles (id, full_name, email, phone, village, district, preferred_language, is_sample_seeded, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, 'te', 1, ?, ?)""",
                (user_id, "శ్రీనివాస రావు (Srinivasa Rao)", demo_email, "9848012345", "మద్దిపాడు / Maddipadu", "ప్రకాశం / Prakasam", now, now),
            )
            conn.commit()
            seed_sample_data(conn, user_id)
        else:
            user_id = user["id"]

        session["user_id"] = user_id
        session.permanent = True
        profile = row_to_dict(conn.execute("SELECT * FROM profiles WHERE id = ?", (user_id,)).fetchone())
        return jsonify({"user": {"id": user_id, "email": demo_email}, "profile": profile})

    @app.route("/api/auth/logout", methods=["POST"])
    def logout():
        session.pop("user_id", None)
        return jsonify({"ok": True})

    @app.route("/api/auth/me", methods=["GET"])
    def auth_me():
        user_id = session.get("user_id")
        if not user_id:
            return jsonify({"user": None, "profile": None}), 200
        conn = get_db(app)
        user = conn.execute("SELECT id, email FROM users WHERE id = ?", (user_id,)).fetchone()
        if not user:
            session.pop("user_id", None)
            return jsonify({"user": None, "profile": None}), 200
        profile = row_to_dict(conn.execute("SELECT * FROM profiles WHERE id = ?", (user_id,)).fetchone())
        return jsonify({"user": {"id": user["id"], "email": user["email"]}, "profile": profile})

    @app.route("/api/auth/reset-password", methods=["POST"])
    def reset_password():
        data = request.get_json(silent=True) or {}
        email = (data.get("email") or "").strip().lower()
        new_password = data.get("new_password") or ""
        if not email:
            return jsonify({"error": "Email is required"}), 400
        conn = get_db(app)
        user = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if not user:
            return jsonify({"error": "No account found with that email"}), 404
        if len(new_password) < 6:
            return jsonify({"error": "New password must be at least 6 characters"}), 400
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (generate_password_hash(new_password), user["id"]),
        )
        conn.commit()
        return jsonify({"ok": True, "message": "Password updated successfully"})

    @app.route("/api/auth/change-password", methods=["POST"])
    @require_auth
    def change_password():
        data = request.get_json(silent=True) or {}
        current_pw = data.get("current_password") or ""
        new_pw = data.get("new_password") or ""
        if len(new_pw) < 6:
            return jsonify({"error": "New password must be at least 6 characters"}), 400
        conn = get_db(app)
        user = conn.execute("SELECT * FROM users WHERE id = ?", (session["user_id"],)).fetchone()
        if not user or not check_password_hash(user["password_hash"], current_pw):
            return jsonify({"error": "Current password is incorrect"}), 400
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (generate_password_hash(new_pw), user["id"]),
        )
        conn.commit()
        return jsonify({"ok": True})

    @app.route("/api/profile", methods=["PUT"])
    @require_auth
    def update_profile():
        data = request.get_json(silent=True) or {}
        user_id = session["user_id"]
        conn = get_db(app)
        lang = data.get("preferred_language", "te")
        if lang not in ("te", "en"):
            lang = "te"
        now = utc_now()
        conn.execute(
            """UPDATE profiles
               SET full_name = ?, phone = ?, village = ?, district = ?, preferred_language = ?, updated_at = ?
               WHERE id = ?""",
            (
                (data.get("full_name") or "").strip(),
                (data.get("phone") or "").strip(),
                (data.get("village") or "").strip(),
                (data.get("district") or "").strip(),
                lang,
                now,
                user_id,
            ),
        )
        conn.commit()
        profile = row_to_dict(conn.execute("SELECT * FROM profiles WHERE id = ?", (user_id,)).fetchone())
        return jsonify({"profile": profile})

    # ---------------- Bootstrap ----------------
    @app.route("/api/bootstrap", methods=["GET"])
    @require_auth
    def bootstrap():
        user_id = session["user_id"]
        conn = get_db(app)
        return jsonify(
            {
                "profile": row_to_dict(conn.execute("SELECT * FROM profiles WHERE id = ?", (user_id,)).fetchone()),
                "farms": rows_to_list(conn.execute("SELECT * FROM farms WHERE user_id = ? ORDER BY created_at DESC", (user_id,)).fetchall()),
                "seasons": rows_to_list(conn.execute("SELECT * FROM seasons WHERE user_id = ? ORDER BY start_date DESC", (user_id,)).fetchall()),
                "expenses": rows_to_list(conn.execute("SELECT * FROM expenses WHERE user_id = ? ORDER BY expense_date DESC, created_at DESC", (user_id,)).fetchall()),
                "labour_entries": rows_to_list(conn.execute("SELECT * FROM labour_entries WHERE user_id = ? ORDER BY work_date DESC, created_at DESC", (user_id,)).fetchall()),
                "labour_payments": rows_to_list(conn.execute("SELECT * FROM labour_payments WHERE user_id = ? ORDER BY payment_date DESC, created_at DESC", (user_id,)).fetchall()),
                "productions": rows_to_list(conn.execute("SELECT * FROM productions WHERE user_id = ? ORDER BY planting_date DESC, created_at DESC", (user_id,)).fetchall()),
                "sales": rows_to_list(conn.execute("SELECT * FROM sales WHERE user_id = ? ORDER BY sale_date DESC, created_at DESC", (user_id,)).fetchall()),
                "receipts": rows_to_list(conn.execute("SELECT * FROM receipts WHERE user_id = ? ORDER BY created_at DESC", (user_id,)).fetchall()),
            }
        )

    # ---------------- Farms CRUD ----------------
    @app.route("/api/farms", methods=["POST"])
    @require_auth
    def create_farm():
        data = request.get_json(silent=True) or {}
        name = (data.get("name") or "").strip()
        if not name:
            return jsonify({"error": "Farm name is required"}), 400
        try:
            area = parse_float(data.get("area_acres", 1), "Land area", 0.01)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        now = utc_now()
        row_id = str(uuid.uuid4())
        conn = get_db(app)
        conn.execute(
            """INSERT INTO farms (id, user_id, name, location, area_acres, soil_type, notes, is_sample, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (row_id, session["user_id"], name, (data.get("location") or "").strip(), area, (data.get("soil_type") or "").strip(), (data.get("notes") or "").strip(), int(bool(data.get("is_sample", False))), now, now),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM farms WHERE id = ?", (row_id,)).fetchone())), 201

    @app.route("/api/farms/<row_id>", methods=["PUT", "DELETE"])
    @require_auth
    def mutate_farm(row_id: str):
        conn = get_db(app)
        user_id = session["user_id"]
        existing = conn.execute("SELECT * FROM farms WHERE id = ? AND user_id = ?", (row_id, user_id)).fetchone()
        if not existing:
            return jsonify({"error": "Farm not found"}), 404
        if request.method == "DELETE":
            conn.execute("DELETE FROM farms WHERE id = ? AND user_id = ?", (row_id, user_id))
            conn.commit()
            return jsonify({"ok": True})
        data = request.get_json(silent=True) or {}
        name = (data.get("name") or "").strip()
        if not name:
            return jsonify({"error": "Farm name is required"}), 400
        try:
            area = parse_float(data.get("area_acres", existing["area_acres"]), "Land area", 0.01)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        now = utc_now()
        conn.execute(
            """UPDATE farms SET name = ?, location = ?, area_acres = ?, soil_type = ?, notes = ?, updated_at = ?
               WHERE id = ? AND user_id = ?""",
            (name, (data.get("location") or "").strip(), area, (data.get("soil_type") or "").strip(), (data.get("notes") or "").strip(), now, row_id, user_id),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM farms WHERE id = ?", (row_id,)).fetchone()))

    # ---------------- Seasons CRUD ----------------
    @app.route("/api/seasons", methods=["POST"])
    @require_auth
    def create_season():
        data = request.get_json(silent=True) or {}
        name = (data.get("name") or "").strip()
        start_date = (data.get("start_date") or "").strip()
        status = data.get("status") or "Active"
        if not name or not start_date:
            return jsonify({"error": "Season name and start date are required"}), 400
        if status not in SEASON_STATUSES:
            status = "Active"
        now = utc_now()
        row_id = str(uuid.uuid4())
        conn = get_db(app)
        conn.execute(
            """INSERT INTO seasons (id, user_id, name, start_date, end_date, status, notes, is_sample, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (row_id, session["user_id"], name, start_date, (data.get("end_date") or "").strip(), status, (data.get("notes") or "").strip(), int(bool(data.get("is_sample", False))), now, now),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM seasons WHERE id = ?", (row_id,)).fetchone())), 201

    @app.route("/api/seasons/<row_id>", methods=["PUT", "DELETE"])
    @require_auth
    def mutate_season(row_id: str):
        conn = get_db(app)
        user_id = session["user_id"]
        existing = conn.execute("SELECT * FROM seasons WHERE id = ? AND user_id = ?", (row_id, user_id)).fetchone()
        if not existing:
            return jsonify({"error": "Season not found"}), 404
        if request.method == "DELETE":
            conn.execute("DELETE FROM seasons WHERE id = ? AND user_id = ?", (row_id, user_id))
            conn.commit()
            return jsonify({"ok": True})
        data = request.get_json(silent=True) or {}
        name = (data.get("name") or "").strip()
        start_date = (data.get("start_date") or "").strip()
        status = data.get("status") or "Active"
        if not name or not start_date:
            return jsonify({"error": "Season name and start date are required"}), 400
        if status not in SEASON_STATUSES:
            status = "Active"
        now = utc_now()
        conn.execute(
            """UPDATE seasons SET name = ?, start_date = ?, end_date = ?, status = ?, notes = ?, updated_at = ?
               WHERE id = ? AND user_id = ?""",
            (name, start_date, (data.get("end_date") or "").strip(), status, (data.get("notes") or "").strip(), now, row_id, user_id),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM seasons WHERE id = ?", (row_id,)).fetchone()))

    # ---------------- Expenses CRUD ----------------
    @app.route("/api/expenses", methods=["POST"])
    @require_auth
    def create_expense():
        data = request.get_json(silent=True) or {}
        user_id = session["user_id"]
        expense_date = (data.get("expense_date") or "").strip()
        category = (data.get("category") or "").strip()
        payment_method = (data.get("payment_method") or "Cash").strip()
        if not expense_date:
            return jsonify({"error": "Expense date is required"}), 400
        if category not in EXPENSE_CATEGORIES:
            return jsonify({"error": "Invalid expense category"}), 400
        if payment_method not in PAYMENT_METHODS:
            payment_method = "Cash"
        try:
            amount = parse_float(data.get("amount"), "Amount", 0.01)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400

        conn = get_db(app)
        farm_id = sanitize_fk(conn, "farms", data.get("farm_id"), user_id)
        season_id = sanitize_fk(conn, "seasons", data.get("season_id"), user_id)
        now = utc_now()
        row_id = str(uuid.uuid4())
        conn.execute(
            """INSERT INTO expenses (id, user_id, farm_id, season_id, expense_date, category, description, amount, quantity, notes, payment_method, is_sample, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                row_id,
                user_id,
                farm_id,
                season_id,
                expense_date,
                category,
                (data.get("description") or "").strip(),
                amount,
                (data.get("quantity") or "").strip(),
                (data.get("notes") or "").strip(),
                payment_method,
                int(bool(data.get("is_sample", False))),
                now,
                now,
            ),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM expenses WHERE id = ?", (row_id,)).fetchone())), 201

    @app.route("/api/expenses/<row_id>", methods=["PUT", "DELETE"])
    @require_auth
    def mutate_expense(row_id: str):
        conn = get_db(app)
        user_id = session["user_id"]
        existing = conn.execute("SELECT * FROM expenses WHERE id = ? AND user_id = ?", (row_id, user_id)).fetchone()
        if not existing:
            return jsonify({"error": "Expense not found"}), 404
        if request.method == "DELETE":
            conn.execute("DELETE FROM expenses WHERE id = ? AND user_id = ?", (row_id, user_id))
            conn.commit()
            return jsonify({"ok": True})
        data = request.get_json(silent=True) or {}
        expense_date = (data.get("expense_date") or "").strip()
        category = (data.get("category") or "").strip()
        payment_method = (data.get("payment_method") or "Cash").strip()
        if not expense_date or category not in EXPENSE_CATEGORIES:
            return jsonify({"error": "Valid expense date and category are required"}), 400
        if payment_method not in PAYMENT_METHODS:
            payment_method = "Cash"
        try:
            amount = parse_float(data.get("amount"), "Amount", 0.01)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        farm_id = sanitize_fk(conn, "farms", data.get("farm_id"), user_id)
        season_id = sanitize_fk(conn, "seasons", data.get("season_id"), user_id)
        now = utc_now()
        conn.execute(
            """UPDATE expenses
               SET farm_id = ?, season_id = ?, expense_date = ?, category = ?, description = ?, amount = ?, quantity = ?, notes = ?, payment_method = ?, is_sample = 0, updated_at = ?
               WHERE id = ? AND user_id = ?""",
            (
                farm_id,
                season_id,
                expense_date,
                category,
                (data.get("description") or "").strip(),
                amount,
                (data.get("quantity") or "").strip(),
                (data.get("notes") or "").strip(),
                payment_method,
                now,
                row_id,
                user_id,
            ),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM expenses WHERE id = ?", (row_id,)).fetchone()))

    # ---------------- Labour CRUD & Payments ----------------
    @app.route("/api/labour_entries", methods=["POST"])
    @require_auth
    def create_labour():
        data = request.get_json(silent=True) or {}
        user_id = session["user_id"]
        worker_name = (data.get("worker_name") or "").strip()
        work_date = (data.get("work_date") or "").strip()
        if not worker_name or not work_date:
            return jsonify({"error": "Worker name and work date are required"}), 400
        try:
            days = parse_float(data.get("working_days", 1), "Working days", 0.25)
            daily_wage = parse_float(data.get("daily_wage", 0), "Daily wage", 0)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        total_wage = round(days * daily_wage, 2)
        if data.get("total_wage") not in (None, ""):
            try:
                total_wage = parse_float(data.get("total_wage"), "Total wage", 0)
            except ValueError as exc:
                return jsonify({"error": str(exc)}), 400
        status = data.get("payment_status") if data.get("payment_status") in ("Paid", "Unpaid") else "Unpaid"
        payment_method = data.get("payment_method") if data.get("payment_method") in PAYMENT_METHODS else "Cash"
        paid_date = (data.get("paid_date") or (work_date if status == "Paid" else "")).strip()

        conn = get_db(app)
        farm_id = sanitize_fk(conn, "farms", data.get("farm_id"), user_id)
        season_id = sanitize_fk(conn, "seasons", data.get("season_id"), user_id)
        now = utc_now()
        row_id = str(uuid.uuid4())
        conn.execute(
            """INSERT INTO labour_entries (id, user_id, farm_id, season_id, worker_name, work_date, work_type, working_days, daily_wage, total_wage, payment_status, paid_date, payment_method, notes, linked_expense_id, is_sample, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)""",
            (
                row_id,
                user_id,
                farm_id,
                season_id,
                worker_name,
                work_date,
                (data.get("work_type") or "").strip(),
                days,
                daily_wage,
                total_wage,
                status,
                paid_date,
                payment_method,
                (data.get("notes") or "").strip(),
                int(bool(data.get("is_sample", False))),
                now,
                now,
            ),
        )
        if status == "Paid" and total_wage > 0:
            conn.execute(
                """INSERT INTO labour_payments (id, user_id, labour_entry_id, payment_date, amount, payment_method, notes, is_sample, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (str(uuid.uuid4()), user_id, row_id, paid_date or work_date, total_wage, payment_method, "Paid at entry", int(bool(data.get("is_sample", False))), now),
            )
        conn.commit()
        entry = row_to_dict(conn.execute("SELECT * FROM labour_entries WHERE id = ?", (row_id,)).fetchone())
        payments = rows_to_list(conn.execute("SELECT * FROM labour_payments WHERE labour_entry_id = ? AND user_id = ?", (row_id, user_id)).fetchall())
        return jsonify({"entry": entry, "payments": payments}), 201

    @app.route("/api/labour_entries/<row_id>", methods=["PUT", "DELETE"])
    @require_auth
    def mutate_labour(row_id: str):
        conn = get_db(app)
        user_id = session["user_id"]
        existing = conn.execute("SELECT * FROM labour_entries WHERE id = ? AND user_id = ?", (row_id, user_id)).fetchone()
        if not existing:
            return jsonify({"error": "Labour entry not found"}), 404
        if request.method == "DELETE":
            conn.execute("DELETE FROM labour_entries WHERE id = ? AND user_id = ?", (row_id, user_id))
            conn.commit()
            return jsonify({"ok": True})
        data = request.get_json(silent=True) or {}
        worker_name = (data.get("worker_name") or "").strip()
        work_date = (data.get("work_date") or "").strip()
        if not worker_name or not work_date:
            return jsonify({"error": "Worker name and work date are required"}), 400
        try:
            days = parse_float(data.get("working_days", existing["working_days"]), "Working days", 0.25)
            daily_wage = parse_float(data.get("daily_wage", existing["daily_wage"]), "Daily wage", 0)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        total_wage = round(days * daily_wage, 2)
        status = data.get("payment_status") if data.get("payment_status") in ("Paid", "Unpaid") else existing["payment_status"]
        payment_method = data.get("payment_method") if data.get("payment_method") in PAYMENT_METHODS else existing["payment_method"]
        paid_date = (data.get("paid_date") or "").strip()
        farm_id = sanitize_fk(conn, "farms", data.get("farm_id"), user_id)
        season_id = sanitize_fk(conn, "seasons", data.get("season_id"), user_id)
        now = utc_now()
        conn.execute(
            """UPDATE labour_entries
               SET farm_id = ?, season_id = ?, worker_name = ?, work_date = ?, work_type = ?, working_days = ?, daily_wage = ?, total_wage = ?, payment_status = ?, paid_date = ?, payment_method = ?, notes = ?, is_sample = 0, updated_at = ?
               WHERE id = ? AND user_id = ?""",
            (
                farm_id,
                season_id,
                worker_name,
                work_date,
                (data.get("work_type") or "").strip(),
                days,
                daily_wage,
                total_wage,
                status,
                paid_date,
                payment_method,
                (data.get("notes") or "").strip(),
                now,
                row_id,
                user_id,
            ),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM labour_entries WHERE id = ?", (row_id,)).fetchone()))

    @app.route("/api/labour_entries/<row_id>/pay", methods=["POST"])
    @require_auth
    def mark_labour_paid(row_id: str):
        conn = get_db(app)
        user_id = session["user_id"]
        existing = conn.execute("SELECT * FROM labour_entries WHERE id = ? AND user_id = ?", (row_id, user_id)).fetchone()
        if not existing:
            return jsonify({"error": "Labour entry not found"}), 404
        data = request.get_json(silent=True) or {}
        payment_date = (data.get("payment_date") or datetime.now().strftime("%Y-%m-%d")).strip()
        payment_method = data.get("payment_method") if data.get("payment_method") in PAYMENT_METHODS else "Cash"
        notes = (data.get("notes") or "Wage settled").strip()
        now = utc_now()
        pay_id = str(uuid.uuid4())
        conn.execute(
            """INSERT INTO labour_payments (id, user_id, labour_entry_id, payment_date, amount, payment_method, notes, is_sample, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)""",
            (pay_id, user_id, row_id, payment_date, existing["total_wage"], payment_method, notes, now),
        )
        conn.execute(
            """UPDATE labour_entries SET payment_status = 'Paid', paid_date = ?, payment_method = ?, updated_at = ?
               WHERE id = ? AND user_id = ?""",
            (payment_date, payment_method, now, row_id, user_id),
        )
        conn.commit()
        return jsonify(
            {
                "entry": row_to_dict(conn.execute("SELECT * FROM labour_entries WHERE id = ?", (row_id,)).fetchone()),
                "payment": row_to_dict(conn.execute("SELECT * FROM labour_payments WHERE id = ?", (pay_id,)).fetchone()),
            }
        )

    # ---------------- Productions CRUD ----------------
    @app.route("/api/productions", methods=["POST"])
    @require_auth
    def create_production():
        data = request.get_json(silent=True) or {}
        user_id = session["user_id"]
        planting_date = (data.get("planting_date") or "").strip()
        if not planting_date:
            return jsonify({"error": "Planting date is required"}), 400
        try:
            area = parse_float(data.get("land_area_acres", 1), "Land area", 0.01)
            harvested = parse_float(data.get("harvested_qty_kg", 0), "Harvested quantity", 0)
            dry = parse_float(data.get("dry_qty_kg", 0), "Dry tobacco quantity", 0)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        conn = get_db(app)
        farm_id = sanitize_fk(conn, "farms", data.get("farm_id"), user_id)
        season_id = sanitize_fk(conn, "seasons", data.get("season_id"), user_id)
        farm_name = (data.get("farm_name_snapshot") or "").strip()
        if not farm_name and farm_id:
            frow = conn.execute("SELECT name FROM farms WHERE id = ?", (farm_id,)).fetchone()
            farm_name = frow["name"] if frow else ""
        now = utc_now()
        row_id = str(uuid.uuid4())
        conn.execute(
            """INSERT INTO productions (id, user_id, farm_id, season_id, farm_name_snapshot, land_area_acres, planting_date, harvest_date, harvested_qty_kg, dry_qty_kg, grade, storage_location, notes, is_sample, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                row_id,
                user_id,
                farm_id,
                season_id,
                farm_name,
                area,
                planting_date,
                (data.get("harvest_date") or "").strip(),
                harvested,
                dry,
                (data.get("grade") or "F1").strip(),
                (data.get("storage_location") or "").strip(),
                (data.get("notes") or "").strip(),
                int(bool(data.get("is_sample", False))),
                now,
                now,
            ),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM productions WHERE id = ?", (row_id,)).fetchone())), 201

    @app.route("/api/productions/<row_id>", methods=["PUT", "DELETE"])
    @require_auth
    def mutate_production(row_id: str):
        conn = get_db(app)
        user_id = session["user_id"]
        existing = conn.execute("SELECT * FROM productions WHERE id = ? AND user_id = ?", (row_id, user_id)).fetchone()
        if not existing:
            return jsonify({"error": "Production record not found"}), 404
        if request.method == "DELETE":
            conn.execute("DELETE FROM productions WHERE id = ? AND user_id = ?", (row_id, user_id))
            conn.commit()
            return jsonify({"ok": True})
        data = request.get_json(silent=True) or {}
        planting_date = (data.get("planting_date") or "").strip()
        if not planting_date:
            return jsonify({"error": "Planting date is required"}), 400
        try:
            area = parse_float(data.get("land_area_acres", existing["land_area_acres"]), "Land area", 0.01)
            harvested = parse_float(data.get("harvested_qty_kg", existing["harvested_qty_kg"]), "Harvested quantity", 0)
            dry = parse_float(data.get("dry_qty_kg", existing["dry_qty_kg"]), "Dry tobacco quantity", 0)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        farm_id = sanitize_fk(conn, "farms", data.get("farm_id"), user_id)
        season_id = sanitize_fk(conn, "seasons", data.get("season_id"), user_id)
        farm_name = (data.get("farm_name_snapshot") or "").strip()
        if not farm_name and farm_id:
            frow = conn.execute("SELECT name FROM farms WHERE id = ?", (farm_id,)).fetchone()
            farm_name = frow["name"] if frow else ""
        now = utc_now()
        conn.execute(
            """UPDATE productions
               SET farm_id = ?, season_id = ?, farm_name_snapshot = ?, land_area_acres = ?, planting_date = ?, harvest_date = ?, harvested_qty_kg = ?, dry_qty_kg = ?, grade = ?, storage_location = ?, notes = ?, is_sample = 0, updated_at = ?
               WHERE id = ? AND user_id = ?""",
            (
                farm_id,
                season_id,
                farm_name,
                area,
                planting_date,
                (data.get("harvest_date") or "").strip(),
                harvested,
                dry,
                (data.get("grade") or "F1").strip(),
                (data.get("storage_location") or "").strip(),
                (data.get("notes") or "").strip(),
                now,
                row_id,
                user_id,
            ),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM productions WHERE id = ?", (row_id,)).fetchone()))

    # ---------------- Sales CRUD ----------------
    @app.route("/api/sales", methods=["POST"])
    @require_auth
    def create_sale():
        data = request.get_json(silent=True) or {}
        user_id = session["user_id"]
        sale_date = (data.get("sale_date") or "").strip()
        buyer_name = (data.get("buyer_name") or "").strip()
        if not sale_date or not buyer_name:
            return jsonify({"error": "Sale date and buyer name are required"}), 400
        try:
            qty = parse_float(data.get("quantity_kg"), "Quantity (KG)", 0.01)
            price = parse_float(data.get("price_per_kg"), "Price per KG", 0)
            total = round(qty * price, 2)
            if data.get("total_amount") not in (None, ""):
                total = parse_float(data.get("total_amount"), "Total sale amount", 0)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        status = data.get("payment_status") if data.get("payment_status") in ("Paid", "Pending") else "Paid"
        payment_method = data.get("payment_method") if data.get("payment_method") in PAYMENT_METHODS else "Bank"

        conn = get_db(app)
        farm_id = sanitize_fk(conn, "farms", data.get("farm_id"), user_id)
        season_id = sanitize_fk(conn, "seasons", data.get("season_id"), user_id)
        now = utc_now()
        row_id = str(uuid.uuid4())
        conn.execute(
            """INSERT INTO sales (id, user_id, farm_id, season_id, sale_date, buyer_name, quantity_kg, price_per_kg, total_amount, grade, payment_status, payment_method, notes, is_sample, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                row_id,
                user_id,
                farm_id,
                season_id,
                sale_date,
                buyer_name,
                qty,
                price,
                total,
                (data.get("grade") or "F1").strip(),
                status,
                payment_method,
                (data.get("notes") or "").strip(),
                int(bool(data.get("is_sample", False))),
                now,
                now,
            ),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM sales WHERE id = ?", (row_id,)).fetchone())), 201

    @app.route("/api/sales/<row_id>", methods=["PUT", "DELETE"])
    @require_auth
    def mutate_sale(row_id: str):
        conn = get_db(app)
        user_id = session["user_id"]
        existing = conn.execute("SELECT * FROM sales WHERE id = ? AND user_id = ?", (row_id, user_id)).fetchone()
        if not existing:
            return jsonify({"error": "Sale record not found"}), 404
        if request.method == "DELETE":
            conn.execute("DELETE FROM sales WHERE id = ? AND user_id = ?", (row_id, user_id))
            conn.commit()
            return jsonify({"ok": True})
        data = request.get_json(silent=True) or {}
        sale_date = (data.get("sale_date") or "").strip()
        buyer_name = (data.get("buyer_name") or "").strip()
        if not sale_date or not buyer_name:
            return jsonify({"error": "Sale date and buyer name are required"}), 400
        try:
            qty = parse_float(data.get("quantity_kg", existing["quantity_kg"]), "Quantity (KG)", 0.01)
            price = parse_float(data.get("price_per_kg", existing["price_per_kg"]), "Price per KG", 0)
            total = round(qty * price, 2)
            if data.get("total_amount") not in (None, ""):
                total = parse_float(data.get("total_amount"), "Total sale amount", 0)
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
        status = data.get("payment_status") if data.get("payment_status") in ("Paid", "Pending") else existing["payment_status"]
        payment_method = data.get("payment_method") if data.get("payment_method") in PAYMENT_METHODS else existing["payment_method"]
        farm_id = sanitize_fk(conn, "farms", data.get("farm_id"), user_id)
        season_id = sanitize_fk(conn, "seasons", data.get("season_id"), user_id)
        now = utc_now()
        conn.execute(
            """UPDATE sales
               SET farm_id = ?, season_id = ?, sale_date = ?, buyer_name = ?, quantity_kg = ?, price_per_kg = ?, total_amount = ?, grade = ?, payment_status = ?, payment_method = ?, notes = ?, is_sample = 0, updated_at = ?
               WHERE id = ? AND user_id = ?""",
            (
                farm_id,
                season_id,
                sale_date,
                buyer_name,
                qty,
                price,
                total,
                (data.get("grade") or "F1").strip(),
                status,
                payment_method,
                (data.get("notes") or "").strip(),
                now,
                row_id,
                user_id,
            ),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM sales WHERE id = ?", (row_id,)).fetchone()))

    # ---------------- Receipts / Bills Upload & Storage ----------------
    @app.route("/api/receipts/upload", methods=["POST"])
    @require_auth
    def upload_receipt():
        user_id = session["user_id"]
        if "file" not in request.files:
            return jsonify({"error": "No file provided"}), 400
        file = request.files["file"]
        if not file or not file.filename:
            return jsonify({"error": "No file selected"}), 400

        safe_name = secure_filename(file.filename) or f"receipt_{uuid.uuid4().hex[:8]}"
        ext = Path(safe_name).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            return jsonify({"error": "Only PNG, JPG, JPEG, WEBP images and PDF files are allowed"}), 400

        user_upload_dir = Path(app.config["UPLOAD_DIR"]) / user_id
        user_upload_dir.mkdir(parents=True, exist_ok=True)
        unique_name = f"{uuid.uuid4().hex}_{safe_name}"
        dest_path = user_upload_dir / unique_name
        file.save(dest_path)

        file_size = dest_path.stat().st_size
        mime_type = file.mimetype or mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
        conn = get_db(app)
        expense_id = sanitize_fk(conn, "expenses", request.form.get("expense_id"), user_id)
        title = (request.form.get("title") or safe_name).strip()
        notes = (request.form.get("notes") or "").strip()

        row_id = str(uuid.uuid4())
        rel_path = f"{user_id}/{unique_name}"
        conn.execute(
            """INSERT INTO receipts (id, user_id, expense_id, title, file_name, file_path, file_type, file_size, notes, is_sample, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)""",
            (row_id, user_id, expense_id, title, safe_name, rel_path, mime_type, file_size, notes, utc_now()),
        )
        conn.commit()
        return jsonify(row_to_dict(conn.execute("SELECT * FROM receipts WHERE id = ?", (row_id,)).fetchone())), 201

    @app.route("/api/receipts/file/<row_id>", methods=["GET"])
    @require_auth
    def get_receipt_file(row_id: str):
        conn = get_db(app)
        row = conn.execute("SELECT * FROM receipts WHERE id = ? AND user_id = ?", (row_id, session["user_id"])).fetchone()
        if not row:
            return jsonify({"error": "Receipt not found"}), 404
        full_path = Path(app.config["UPLOAD_DIR"]) / row["file_path"]
        if not full_path.exists():
            return jsonify({"error": "File missing on disk"}), 404
        as_attachment = request.args.get("download") == "1"
        return send_file(full_path, mimetype=row["file_type"], as_attachment=as_attachment, download_name=row["file_name"])

    @app.route("/api/receipts/<row_id>", methods=["DELETE"])
    @require_auth
    def delete_receipt(row_id: str):
        conn = get_db(app)
        user_id = session["user_id"]
        row = conn.execute("SELECT * FROM receipts WHERE id = ? AND user_id = ?", (row_id, user_id)).fetchone()
        if not row:
            return jsonify({"error": "Receipt not found"}), 404
        full_path = Path(app.config["UPLOAD_DIR"]) / row["file_path"]
        if full_path.exists():
            try:
                full_path.unlink()
            except OSError:
                pass
        conn.execute("DELETE FROM receipts WHERE id = ? AND user_id = ?", (row_id, user_id))
        conn.commit()
        return jsonify({"ok": True})

    # ---------------- Sample Data & Backup/Restore ----------------
    @app.route("/api/demo/seed", methods=["POST"])
    @require_auth
    def api_seed_demo():
        conn = get_db(app)
        seed_sample_data(conn, session["user_id"])
        return jsonify({"ok": True})

    @app.route("/api/demo/clear", methods=["DELETE"])
    @require_auth
    def api_clear_demo():
        conn = get_db(app)
        user_id = session["user_id"]
        for tbl in ("labour_payments", "receipts", "sales", "productions", "labour_entries", "expenses", "seasons", "farms"):
            conn.execute(f"DELETE FROM {tbl} WHERE user_id = ? AND is_sample = 1", (user_id,))
        conn.execute("UPDATE profiles SET is_sample_seeded = 0, updated_at = ? WHERE id = ?", (utc_now(), user_id))
        conn.commit()
        return jsonify({"ok": True})

    @app.route("/api/backup/restore", methods=["POST"])
    @require_auth
    def restore_backup():
        payload = request.get_json(silent=True) or {}
        data = payload.get("data") if isinstance(payload.get("data"), dict) else payload
        mode = payload.get("mode", "merge")
        user_id = session["user_id"]
        if not isinstance(data, dict):
            return jsonify({"error": "Invalid backup format"}), 400

        conn = get_db(app)
        now = utc_now()
        try:
            if mode == "replace":
                for tbl in ("labour_payments", "sales", "productions", "labour_entries", "expenses", "seasons", "farms"):
                    conn.execute(f"DELETE FROM {tbl} WHERE user_id = ?", (user_id,))

            farm_id_map = {}
            for f in data.get("farms", []):
                old_id = f.get("id") or str(uuid.uuid4())
                new_id = str(uuid.uuid4()) if mode == "merge" else old_id
                farm_id_map[old_id] = new_id
                conn.execute(
                    """INSERT OR REPLACE INTO farms (id, user_id, name, location, area_acres, soil_type, notes, is_sample, created_at, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (new_id, user_id, f.get("name", "Farm"), f.get("location", ""), float(f.get("area_acres", 1)), f.get("soil_type", ""), f.get("notes", ""), int(bool(f.get("is_sample", False))), f.get("created_at", now), now),
                )

            season_id_map = {}
            for s in data.get("seasons", []):
                old_id = s.get("id") or str(uuid.uuid4())
                new_id = str(uuid.uuid4()) if mode == "merge" else old_id
                season_id_map[old_id] = new_id
                conn.execute(
                    """INSERT OR REPLACE INTO seasons (id, user_id, name, start_date, end_date, status, notes, is_sample, created_at, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (new_id, user_id, s.get("name", "Season"), s.get("start_date", now[:10]), s.get("end_date", ""), s.get("status", "Active"), s.get("notes", ""), int(bool(s.get("is_sample", False))), s.get("created_at", now), now),
                )

            for e in data.get("expenses", []):
                new_id = str(uuid.uuid4())
                conn.execute(
                    """INSERT INTO expenses (id, user_id, farm_id, season_id, expense_date, category, description, amount, quantity, notes, payment_method, is_sample, created_at, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (new_id, user_id, farm_id_map.get(e.get("farm_id")), season_id_map.get(e.get("season_id")), e.get("expense_date", now[:10]), e.get("category", "Other Expenses"), e.get("description", ""), float(e.get("amount", 0)), e.get("quantity", ""), e.get("notes", ""), e.get("payment_method", "Cash"), int(bool(e.get("is_sample", False))), e.get("created_at", now), now),
                )

            labour_id_map = {}
            for l in data.get("labour_entries", []):
                old_id = l.get("id") or str(uuid.uuid4())
                new_id = str(uuid.uuid4())
                labour_id_map[old_id] = new_id
                conn.execute(
                    """INSERT INTO labour_entries (id, user_id, farm_id, season_id, worker_name, work_date, work_type, working_days, daily_wage, total_wage, payment_status, paid_date, payment_method, notes, linked_expense_id, is_sample, created_at, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)""",
                    (new_id, user_id, farm_id_map.get(l.get("farm_id")), season_id_map.get(l.get("season_id")), l.get("worker_name", "Worker"), l.get("work_date", now[:10]), l.get("work_type", ""), float(l.get("working_days", 1)), float(l.get("daily_wage", 0)), float(l.get("total_wage", 0)), l.get("payment_status", "Unpaid"), l.get("paid_date", ""), l.get("payment_method", "Cash"), l.get("notes", ""), int(bool(l.get("is_sample", False))), l.get("created_at", now), now),
                )

            for lp in data.get("labour_payments", []):
                mapped_entry = labour_id_map.get(lp.get("labour_entry_id"))
                if mapped_entry:
                    conn.execute(
                        """INSERT INTO labour_payments (id, user_id, labour_entry_id, payment_date, amount, payment_method, notes, is_sample, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (str(uuid.uuid4()), user_id, mapped_entry, lp.get("payment_date", now[:10]), float(lp.get("amount", 0)), lp.get("payment_method", "Cash"), lp.get("notes", ""), int(bool(lp.get("is_sample", False))), lp.get("created_at", now)),
                    )

            for p in data.get("productions", []):
                conn.execute(
                    """INSERT INTO productions (id, user_id, farm_id, season_id, farm_name_snapshot, land_area_acres, planting_date, harvest_date, harvested_qty_kg, dry_qty_kg, grade, storage_location, notes, is_sample, created_at, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (str(uuid.uuid4()), user_id, farm_id_map.get(p.get("farm_id")), season_id_map.get(p.get("season_id")), p.get("farm_name_snapshot", ""), float(p.get("land_area_acres", 1)), p.get("planting_date", now[:10]), p.get("harvest_date", ""), float(p.get("harvested_qty_kg", 0)), float(p.get("dry_qty_kg", 0)), p.get("grade", "F1"), p.get("storage_location", ""), p.get("notes", ""), int(bool(p.get("is_sample", False))), p.get("created_at", now), now),
                )

            for sl in data.get("sales", []):
                conn.execute(
                    """INSERT INTO sales (id, user_id, farm_id, season_id, sale_date, buyer_name, quantity_kg, price_per_kg, total_amount, grade, payment_status, payment_method, notes, is_sample, created_at, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (str(uuid.uuid4()), user_id, farm_id_map.get(sl.get("farm_id")), season_id_map.get(sl.get("season_id")), sl.get("sale_date", now[:10]), sl.get("buyer_name", "Buyer"), float(sl.get("quantity_kg", 0)), float(sl.get("price_per_kg", 0)), float(sl.get("total_amount", 0)), sl.get("grade", "F1"), sl.get("payment_status", "Paid"), sl.get("payment_method", "Bank"), sl.get("notes", ""), int(bool(sl.get("is_sample", False))), sl.get("created_at", now), now),
                )
            conn.commit()
        except Exception as exc:
            conn.rollback()
            return jsonify({"error": f"Failed to restore backup: {exc}"}), 400
        return jsonify({"ok": True})


app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    app.run(host="127.0.0.1", port=port, debug=False)
