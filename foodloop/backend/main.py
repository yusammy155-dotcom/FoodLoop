"""FoodLoop 后端（仅用 Python 标准库）。

启动：python main.py
监听：http://localhost:8000
"""
import json
import re
import sqlite3
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# ===== DB =====
DB_PATH = Path(__file__).parent / "foodloop.db"

CATEGORIES = {"蔬菜", "水果", "肉类", "水产", "蛋奶", "主食", "调味品", "其他"}
LOCATIONS = {"冷藏", "冷冻", "常温"}
NEAR_EXPIRE_DAYS = 3

# ===== 评分权重（可调参数） =====
W_COVERAGE = 50      # 食材覆盖率
W_NEAR_USE = 25     # 临期食材利用率
W_MISSING  = 15     # 每缺一种食材扣的分数
W_PREF     = 10     # 偏好修正
MAX_PREF_BONUS = 10

# ===== 类别建议表：保质期（天）+ 推荐储存位置 =====
CATEGORY_SUGGEST = {
    "蔬菜":   {"shelf_days": 5,  "location": "冷藏"},
    "水果":   {"shelf_days": 7,  "location": "冷藏"},
    "肉类":   {"shelf_days": 2,  "location": "冷冻"},
    "水产":   {"shelf_days": 1,  "location": "冷冻"},
    "蛋奶":   {"shelf_days": 14, "location": "冷藏"},
    "主食":   {"shelf_days": 30, "location": "常温"},
    "调味品": {"shelf_days": 180, "location": "常温"},
    "其他":   {"shelf_days": 7,  "location": "冷藏"},
}


def suggest_expiry(category: str, purchase: date) -> str:
    """根据类别推荐保质期 = 购买日期 + shelf_days"""
    days = CATEGORY_SUGGEST.get(category, CATEGORY_SUGGEST["其他"])["shelf_days"]
    return (purchase + timedelta(days=days)).isoformat()


def suggest_location(category: str) -> str:
    return CATEGORY_SUGGEST.get(category, CATEGORY_SUGGEST["其他"])["location"]


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_conn()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS ingredients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            category TEXT NOT NULL,
            quantity REAL NOT NULL DEFAULT 0,
            unit TEXT NOT NULL DEFAULT '份',
            purchase_date TEXT NOT NULL,
            expiry_date TEXT NOT NULL,
            storage_location TEXT NOT NULL DEFAULT '冷藏',
            storage_method TEXT NOT NULL DEFAULT '冷藏'
        )
    """)
    # 菜谱表
    conn.execute("""
        CREATE TABLE IF NOT EXISTS recipes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            category TEXT NOT NULL,
            taste TEXT NOT NULL,
            difficulty INTEGER NOT NULL,
            cooking_time INTEGER NOT NULL,
            ingredients TEXT NOT NULL,   -- JSON: [[name, qty, unit], ...]
            steps TEXT NOT NULL
        )
    """)
    # 采购清单表（勾选状态）
    conn.execute("""
        CREATE TABLE IF NOT EXISTS shopping_list (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            quantity REAL NOT NULL,
            unit TEXT NOT NULL,
            source_recipe TEXT,
            checked INTEGER NOT NULL DEFAULT 0,
            UNIQUE(name, unit)
        )
    """)
    # 消耗记录表
    conn.execute("""
        CREATE TABLE IF NOT EXISTS consume_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ingredient_name TEXT NOT NULL,
            category TEXT,
            quantity REAL NOT NULL,
            unit TEXT NOT NULL,
            log_type TEXT NOT NULL,   -- cooking / expired / adjust / other
            log_date TEXT NOT NULL,
            note TEXT
        )
    """)
    # 烹饪记录表（美食明信片）
    conn.execute("""
        CREATE TABLE IF NOT EXISTS cooking_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            recipe_id INTEGER,
            recipe_name TEXT NOT NULL,
            photo_path TEXT,
            cooked_date TEXT NOT NULL,
            rating INTEGER NOT NULL DEFAULT 3,
            comment TEXT,
            ingredients_used TEXT,    -- JSON
            created_at TEXT NOT NULL
        )
    """)
    conn.commit()
    conn.close()
    seed_recipes_if_empty()


UPLOAD_DIR = Path(__file__).parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)


# ===== 消耗记录工具 =====
def log_consume(ingredient_name: str, category: str, quantity: float, unit: str,
                log_type: str, note: str = "", conn=None):
    own_conn = conn is None
    if own_conn:
        conn = get_conn()
    conn.execute(
        "INSERT INTO consume_logs (ingredient_name, category, quantity, unit, log_type, log_date, note) VALUES (?,?,?,?,?,?,?)",
        (ingredient_name, category, quantity, unit, log_type, date.today().isoformat(), note),
    )
    if own_conn:
        conn.commit()
        conn.close()


# ===== 临期算法 =====
def days_left(expiry: str) -> int:
    y, m, d = map(int, expiry.split("-"))
    return (date(y, m, d) - date.today()).days


def status_of(d: int) -> str:
    if d < 0:
        return "已过期"
    if d == 0:
        return "临期"
    if d <= NEAR_EXPIRE_DAYS:
        return "即将临期"
    return "正常"


def row_to_dict(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["days_left"] = days_left(d["expiry_date"])
    d["status"] = status_of(d["days_left"])
    return d


# ===== 菜谱种子 =====
def seed_recipes_if_empty():
    from seed_recipes import RECIPES
    conn = get_conn()
    n = conn.execute("SELECT COUNT(*) c FROM recipes").fetchone()["c"]
    if n == 0:
        for r in RECIPES:
            conn.execute(
                "INSERT INTO recipes (name, category, taste, difficulty, cooking_time, ingredients, steps) VALUES (?,?,?,?,?,?,?)",
                (r["name"], r["category"], r["taste"], r["difficulty"], r["cooking_time"],
                 json.dumps(r["ingredients"], ensure_ascii=False), r["steps"]),
            )
        conn.commit()
    conn.close()


# ===== 菜谱评分算法 =====
def score_recipe(recipe_row: sqlite3.Row, inventory: list) -> dict:
    """
    inventory: 已带 days_left/status 的食材字典列表。
    返回 {score, coverage, near_used, missing, reason}
    """
    needed = json.loads(recipe_row["ingredients"])  # [[name, qty, unit], ...]
    # 库存索引：key=(name, unit) -> ingredient dict
    inv_index = {(x["name"], x["unit"]): x for x in inventory}

    hit = 0
    near_used = 0
    missing = []
    for name, qty, unit in needed:
        inv = inv_index.get((name, unit))
        if inv and inv["quantity"] >= qty:
            hit += 1
            if inv["status"] in ("即将临期", "临期"):
                near_used += 1
        else:
            missing.append({"name": name, "need": qty, "unit": unit})

    total = len(needed)
    coverage = hit / total if total else 0

    # 各项分数
    s_cov = coverage * W_COVERAGE
    s_near = (near_used / total * W_NEAR_USE) if total else 0
    s_miss = len(missing) * W_MISSING

    score = round(max(0, min(100, s_cov + s_near - s_miss)))

    # 推荐理由
    reasons = []
    if coverage == 1:
        reasons.append("库存食材齐全")
    else:
        reasons.append(f"食材覆盖率 {int(coverage * 100)}%")
    if near_used:
        reasons.append(f"可消耗 {near_used} 种临期食材")
    if missing:
        reasons.append(f"还需购买 {len(missing)} 种食材")
    else:
        reasons.append("无需额外采购")

    return {
        "id": recipe_row["id"],
        "name": recipe_row["name"],
        "category": recipe_row["category"],
        "taste": recipe_row["taste"],
        "difficulty": recipe_row["difficulty"],
        "cooking_time": recipe_row["cooking_time"],
        "ingredients": needed,
        "steps": recipe_row["steps"],
        "score": score,
        "coverage": round(coverage, 2),
        "near_used": near_used,
        "missing": missing,
        "reason": "，".join(reasons),
    }


def compute_missing(recipe_row: sqlite3.Row, inventory: list) -> list:
    """单道菜缺失食材（用于加入采购清单）"""
    needed = json.loads(recipe_row["ingredients"])
    inv_index = {(x["name"], x["unit"]): x for x in inventory}
    missing = []
    for name, qty, unit in needed:
        inv = inv_index.get((name, unit))
        have = inv["quantity"] if inv else 0
        if have < qty:
            missing.append({"name": name, "need": round(qty - have, 2), "unit": unit})
    return missing


# ===== HTTP Handler =====
class Handler(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "http://localhost:5173")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _json(self, code: int, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self) -> dict:
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        init_db()
        path = self.path.split("?")[0]
        qs = self._parse_qs()

        # 静态托管 /uploads/xxx.jpg
        if path.startswith("/uploads/"):
            return self._serve_upload(path)

        if path == "/api/health":
            return self._json(200, {"status": "ok", "app": "FoodLoop"})

        # 前端静态文件 / 静态资源
        if not path.startswith("/api/"):
            return self._serve_spa(path)

        if path == "/api/ingredients":
            return self._list(qs)

        if path == "/api/ingredients/stats":
            return self._stats()

        m = re.match(r"^/api/ingredients/(\d+)$", path)
        if m:
            return self._get_one(int(m.group(1)))

        if path == "/api/recipes/recommend":
            return self._recommend(qs)

        if path == "/api/shopping":
            return self._shopping_list()

        if path == "/api/stats":
            return self._stats_data()

        if path == "/api/pet":
            return self._pet_state()

        if path == "/api/diary":
            return self._diary_list(qs)

        if path == "/api/suggest":
            return self._suggest(qs)

        if path == "/api/recipes/search":
            return self._recipes_search(qs)

        return self._json(404, {"error": "not found"})

    def do_POST(self):
        init_db()
        path = self.path.split("?")[0]
        if path == "/api/ingredients":
            return self._create(self._read_body())
        if path == "/api/recipes/add-to-shopping":
            return self._add_recipe_to_shopping(self._read_body())
        if path == "/api/recipes":
            return self._recipe_create(self._read_body())
        if path == "/api/diary":
            return self._diary_create_multipart()
        return self._json(404, {"error": "not found"})

    def do_PUT(self):
        init_db()
        path = self.path.split("?")[0]
        m = re.match(r"^/api/ingredients/(\d+)$", path)
        if m:
            return self._update(int(m.group(1)), self._read_body())
        m2 = re.match(r"^/api/shopping/(\d+)$", path)
        if m2:
            return self._update_shopping(int(m2.group(1)), self._read_body())
        return self._json(404, {"error": "not found"})

    def do_PATCH(self):
        init_db()
        path = self.path.split("?")[0]
        m = re.match(r"^/api/ingredients/(\d+)/quantity$", path)
        if m:
            return self._patch_quantity(int(m.group(1)), self._read_body())
        m2 = re.match(r"^/api/shopping/(\d+)/toggle$", path)
        if m2:
            return self._toggle_shopping(int(m2.group(1)))
        m3 = re.match(r"^/api/shopping/check-in$", path)
        if m3:
            return self._check_in()
        m4 = re.match(r"^/api/ingredients/(\d+)/eat$", path)
        if m4:
            return self._consume_ingredient(int(m4.group(1)), log_type="cooking")
        m5 = re.match(r"^/api/ingredients/(\d+)/discard$", path)
        if m5:
            return self._consume_ingredient(int(m5.group(1)), log_type="expired")
        return self._json(404, {"error": "not found"})

    def do_DELETE(self):
        init_db()
        path = self.path.split("?")[0]
        m = re.match(r"^/api/ingredients/(\d+)$", path)
        if m:
            return self._delete(int(m.group(1)))
        m2 = re.match(r"^/api/shopping/(\d+)$", path)
        if m2:
            return self._delete_shopping(int(m2.group(1)))
        m3 = re.match(r"^/api/diary/(\d+)$", path)
        if m3:
            return self._diary_delete(int(m3.group(1)))
        return self._json(404, {"error": "not found"})

    # ----- 业务 -----
    def _parse_qs(self) -> dict:
        if "?" not in self.path:
            return {}
        from urllib.parse import parse_qs
        return {k: v[0] for k, v in parse_qs(self.path.split("?", 1)[1]).items()}

    def _list(self, qs):
        sql = "SELECT * FROM ingredients WHERE 1=1"
        params = []
        if qs.get("search"):
            sql += " AND name LIKE ?"
            params.append(f"%{qs['search']}%")
        if qs.get("category"):
            sql += " AND category = ?"
            params.append(qs["category"])
        if qs.get("storage_location"):
            sql += " AND storage_location = ?"
            params.append(qs["storage_location"])
        sort_by = qs.get("sort_by", "purchase_date")
        if sort_by not in ("purchase_date", "expiry_date", "name"):
            sort_by = "purchase_date"
        sql += f" ORDER BY {sort_by} ASC"

        conn = get_conn()
        rows = conn.execute(sql, params).fetchall()
        conn.close()
        return self._json(200, [row_to_dict(r) for r in rows])

    def _stats(self):
        conn = get_conn()
        rows = conn.execute("SELECT * FROM ingredients").fetchall()
        conn.close()
        items = [row_to_dict(r) for r in rows]
        return self._json(200, {
            "total": len(items),
            "near_expiring": sum(1 for x in items if x["status"] in ("即将临期", "临期", "已过期")),
        })

    def _get_one(self, iid):
        conn = get_conn()
        row = conn.execute("SELECT * FROM ingredients WHERE id = ?", (iid,)).fetchone()
        conn.close()
        if not row:
            return self._json(404, {"error": "食材不存在"})
        return self._json(200, row_to_dict(row))

    def _create(self, body):
        for k in ("name", "category", "quantity", "purchase_date"):
            if k not in body:
                return self._json(400, {"error": f"缺少字段 {k}"})
        if body["category"] not in CATEGORIES:
            return self._json(400, {"error": "未知分类"})
        if float(body["quantity"]) < 0:
            return self._json(400, {"error": "数量不能为负"})
        # 自动填建议值
        p = date.fromisoformat(body["purchase_date"])
        expiry = body.get("expiry_date") or suggest_expiry(body["category"], p)
        location = body.get("storage_location") or suggest_location(body["category"])
        conn = get_conn()
        cur = conn.execute(
            """INSERT INTO ingredients
               (name, category, quantity, unit, purchase_date, expiry_date, storage_location, storage_method)
               VALUES (?,?,?,?,?,?,?,?)""",
            (
                body["name"], body["category"], float(body["quantity"]),
                body.get("unit", "份"), body["purchase_date"], expiry,
                location, body.get("storage_method", location),
            ),
        )
        conn.commit()
        new_id = cur.lastrowid
        conn.close()
        return self._json(200, {"id": new_id, "expiry_date": expiry, "storage_location": location})

    def _update(self, iid, body):
        conn = get_conn()
        exists = conn.execute("SELECT id FROM ingredients WHERE id = ?", (iid,)).fetchone()
        if not exists:
            conn.close()
            return self._json(404, {"error": "食材不存在"})
        p = date.fromisoformat(body["purchase_date"])
        expiry = body.get("expiry_date") or suggest_expiry(body["category"], p)
        location = body.get("storage_location") or suggest_location(body["category"])
        conn.execute(
            """UPDATE ingredients SET
               name=?, category=?, quantity=?, unit=?, purchase_date=?, expiry_date=?,
               storage_location=?, storage_method=? WHERE id=?""",
            (
                body["name"], body["category"], float(body["quantity"]),
                body.get("unit", "份"), body["purchase_date"], expiry,
                location, body.get("storage_method", location), iid,
            ),
        )
        conn.commit()
        conn.close()
        return self._json(200, {"ok": True})

    def _patch_quantity(self, iid, body):
        q = float(body.get("quantity", 0))
        if q < 0:
            return self._json(400, {"error": "数量不能为负"})
        conn = get_conn()
        cur = conn.execute("UPDATE ingredients SET quantity = ? WHERE id = ?", (q, iid))
        conn.commit()
        affected = cur.rowcount
        conn.close()
        if affected == 0:
            return self._json(404, {"error": "食材不存在"})
        return self._json(200, {"ok": True})

    def _delete(self, iid):
        conn = get_conn()
        row = conn.execute("SELECT * FROM ingredients WHERE id = ?", (iid,)).fetchone()
        if not row:
            conn.close()
            return self._json(404, {"error": "食材不存在"})
        # 根据剩余天数自动归类：已过期记 expired，其余记 other
        d = days_left(row["expiry_date"])
        log_type = "expired" if d < 0 else "other"
        conn.execute("DELETE FROM ingredients WHERE id = ?", (iid,))
        conn.commit()
        conn.close()
        log_consume(row["name"], row["category"], row["quantity"], row["unit"],
                    log_type, note=f"删除时剩余 {d} 天")
        return self._json(200, {"ok": True})

    # ===== 菜谱推荐 =====
    def _recommend(self, qs):
        conn = get_conn()
        inv_rows = conn.execute("SELECT * FROM ingredients").fetchall()
        inv = [row_to_dict(r) for r in inv_rows]
        recipe_rows = conn.execute("SELECT * FROM recipes").fetchall()
        conn.close()

        results = [score_recipe(r, inv) for r in recipe_rows]
        results.sort(key=lambda x: -x["score"])

        # 筛选
        if qs.get("category"):
            results = [x for x in results if x["category"] == qs["category"]]
        if qs.get("difficulty"):
            results = [x for x in results if x["difficulty"] == int(qs["difficulty"])]
        if qs.get("taste"):
            results = [x for x in results if x["taste"] == qs["taste"]]

        limit = int(qs.get("limit", 30))
        return self._json(200, results[:limit])

    # ===== 采购清单 =====
    def _shopping_list(self):
        conn = get_conn()
        rows = conn.execute("SELECT * FROM shopping_list ORDER BY checked ASC, id DESC").fetchall()
        conn.close()
        return self._json(200, [dict(r) for r in rows])

    def _add_recipe_to_shopping(self, body):
        """把某道菜的缺失食材合并到采购清单"""
        recipe_id = body.get("recipe_id")
        if not recipe_id:
            return self._json(400, {"error": "缺少 recipe_id"})
        conn = get_conn()
        r = conn.execute("SELECT * FROM recipes WHERE id = ?", (recipe_id,)).fetchone()
        if not r:
            conn.close()
            return self._json(404, {"error": "菜谱不存在"})
        inv_rows = conn.execute("SELECT * FROM ingredients").fetchall()
        inv = [row_to_dict(x) for x in inv_rows]
        missing = compute_missing(r, inv)
        added = []
        for item in missing:
            existing = conn.execute(
                "SELECT * FROM shopping_list WHERE name = ? AND unit = ?",
                (item["name"], item["unit"]),
            ).fetchone()
            if existing:
                # 合并数量
                new_qty = existing["quantity"] + item["need"]
                conn.execute(
                    "UPDATE shopping_list SET quantity = ?, source_recipe = ? WHERE id = ?",
                    (new_qty, r["name"], existing["id"]),
                )
                added.append({"name": item["name"], "action": "合并", "new_quantity": new_qty})
            else:
                conn.execute(
                    "INSERT INTO shopping_list (name, quantity, unit, source_recipe, checked) VALUES (?,?,?,?,0)",
                    (item["name"], item["need"], item["unit"], r["name"]),
                )
                added.append({"name": item["name"], "action": "新增", "new_quantity": item["need"]})
        conn.commit()
        conn.close()
        return self._json(200, {"added": added})

    def _update_shopping(self, sid, body):
        q = float(body.get("quantity", 0))
        if q < 0:
            return self._json(400, {"error": "数量不能为负"})
        conn = get_conn()
        cur = conn.execute("UPDATE shopping_list SET quantity = ? WHERE id = ?", (q, sid))
        conn.commit()
        affected = cur.rowcount
        conn.close()
        if affected == 0:
            return self._json(404, {"error": "采购项不存在"})
        return self._json(200, {"ok": True})

    def _toggle_shopping(self, sid):
        conn = get_conn()
        cur = conn.execute("UPDATE shopping_list SET checked = 1 - checked WHERE id = ?", (sid,))
        conn.commit()
        affected = cur.rowcount
        conn.close()
        if affected == 0:
            return self._json(404, {"error": "采购项不存在"})
        return self._json(200, {"ok": True})

    def _delete_shopping(self, sid):
        conn = get_conn()
        cur = conn.execute("DELETE FROM shopping_list WHERE id = ?", (sid,))
        conn.commit()
        affected = cur.rowcount
        conn.close()
        if affected == 0:
            return self._json(404, {"error": "采购项不存在"})
        return self._json(200, {"ok": True})

    def _check_in(self):
        """勾选完成后一键入库：把已勾选的食材添加到 ingredients 表"""
        today = date.today().isoformat()
        conn = get_conn()
        rows = conn.execute("SELECT * FROM shopping_list WHERE checked = 1").fetchall()
        added = []
        for r in rows:
            existing = conn.execute(
                "SELECT * FROM ingredients WHERE name = ? AND unit = ?",
                (r["name"], r["unit"]),
            ).fetchone()
            if existing:
                new_qty = existing["quantity"] + r["quantity"]
                conn.execute("UPDATE ingredients SET quantity = ? WHERE id = ?", (new_qty, existing["id"]))
                added.append({"name": r["name"], "action": "增加", "new_quantity": new_qty})
            else:
                conn.execute(
                    """INSERT INTO ingredients
                       (name, category, quantity, unit, purchase_date, expiry_date, storage_location, storage_method)
                       VALUES (?,?,?,?,?,?,?,?)""",
                    (r["name"], "其他", r["quantity"], r["unit"], today, today, "冷藏", "冷藏"),
                )
                added.append({"name": r["name"], "action": "新建", "new_quantity": r["quantity"]})
            conn.execute("DELETE FROM shopping_list WHERE id = ?", (r["id"],))
        conn.commit()
        conn.close()
        return self._json(200, {"added": added, "count": len(added)})

    # ===== 统计接口（支持 range=day|week|month|year|total） =====
    def _stats_data(self):
        qs = self._parse_qs()
        range_key = qs.get("range", "total")

        conn = get_conn()
        all_logs = conn.execute("SELECT * FROM consume_logs").fetchall()
        rows = conn.execute("SELECT * FROM ingredients").fetchall()
        conn.close()

        # 按 range 过滤 logs
        today = date.today()
        if range_key == "day":
            cutoff = today.isoformat()
            logs = [r for r in all_logs if r["log_date"] == cutoff]
        elif range_key == "week":
            start = (today - timedelta(days=6)).isoformat()
            logs = [r for r in all_logs if start <= r["log_date"] <= today.isoformat()]
        elif range_key == "month":
            start = (today - timedelta(days=29)).isoformat()
            logs = [r for r in all_logs if start <= r["log_date"] <= today.isoformat()]
        elif range_key == "year":
            start = (today - timedelta(days=364)).isoformat()
            logs = [r for r in all_logs if start <= r["log_date"] <= today.isoformat()]
        else:  # total
            logs = list(all_logs)

        cooked = sum(r["quantity"] for r in logs if r["log_type"] == "cooking")
        wasted = sum(r["quantity"] for r in logs if r["log_type"] == "expired")
        total_consumed = cooked + wasted
        utilization = round(cooked / total_consumed * 100, 1) if total_consumed > 0 else 0.0

        # 按类别分布
        by_cat = {}
        for r in logs:
            cat = r["category"] or "其他"
            by_cat.setdefault(cat, {"cooked": 0, "wasted": 0})
            if r["log_type"] == "cooking":
                by_cat[cat]["cooked"] += r["quantity"]
            elif r["log_type"] == "expired":
                by_cat[cat]["wasted"] += r["quantity"]

        # 近 7 天趋势（不受 range 影响，用于折线图）
        trend = []
        for i in range(6, -1, -1):
            day = (today - timedelta(days=i)).isoformat()
            day_logs = [r for r in all_logs if r["log_date"] == day]
            c = sum(r["quantity"] for r in day_logs if r["log_type"] == "cooking")
            w = sum(r["quantity"] for r in day_logs if r["log_type"] == "expired")
            trend.append({"date": day[5:], "cooked": round(c, 2), "wasted": round(w, 2)})

        return self._json(200, {
            "range": range_key,
            "current_stock_count": len(rows),
            "cooked": round(cooked, 2),
            "wasted": round(wasted, 2),
            "utilization": utilization,
            "estimated_loss_yuan": round(wasted * 5, 1),
            "by_category": by_cat,
            "trend_7d": trend,
        })

    # ===== 小猫状态机 =====
    def _pet_state(self):
        conn = get_conn()
        logs = conn.execute("SELECT * FROM consume_logs").fetchall()
        inv = conn.execute("SELECT * FROM ingredients").fetchall()
        conn.close()

        # 经验：每次成功消耗（cooking + expired）得 10 xp；每次添加食材得 2 xp
        xp = 0
        xp += len(logs) * 10
        xp += len(inv) * 2

        # 等级：每 100 xp 升 1 级
        level = xp // 100 + 1
        xp_in_level = xp % 100

        # 活力（0-100）：基于库存中"非临期"食材占比 + 临期消耗率
        total_inv = len(inv)
        near_count = 0
        fresh_count = 0
        for r in inv:
            d = days_left(r["expiry_date"])
            if d < 0 or d <= NEAR_EXPIRE_DAYS:
                near_count += 1
            else:
                fresh_count += 1

        # 基础活力：新鲜食材占比 70% + 临期被消耗率 30%
        fresh_ratio = fresh_count / total_inv if total_inv > 0 else 1
        cooking_logs = [l for l in logs if l["log_type"] == "cooking"]
        expired_logs = [l for l in logs if l["log_type"] == "expired"]
        total_used = len(cooking_logs) + len(expired_logs)
        used_ratio = len(cooking_logs) / total_used if total_used > 0 else 1

        energy = round(fresh_ratio * 70 + used_ratio * 30)
        energy = max(0, min(100, energy))

        # 状态派生
        if energy >= 80:
            mood = "开心"
        elif energy >= 50:
            mood = "健康"
        elif energy >= 25:
            mood = "疲惫"
        else:
            mood = "生病"

        # 状态原因
        reasons = []
        if near_count > 0:
            reasons.append(f"有 {near_count} 种临期食材待消耗")
        if expired_logs:
            reasons.append(f"近期浪费 {len(expired_logs)} 次")
        if cooking_logs:
            reasons.append(f"已烹饪 {len(cooking_logs)} 次，继续保持")
        if not reasons:
            reasons.append("暂无操作记录，添加食材开始陪伴吧")

        return self._json(200, {
            "xp": xp,
            "level": level,
            "xp_in_level": xp_in_level,
            "energy": energy,
            "mood": mood,
            "reasons": reasons,
            "near_count": near_count,
        })

    # ===== 静态托管 =====
    def _serve_upload(self, path):
        fname = path[len("/uploads/"):]
        fpath = UPLOAD_DIR / fname
        if not fpath.exists() or not fpath.is_file():
            return self._json(404, {"error": "文件不存在"})
        ext = fpath.suffix.lower()
        mime = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
                ".gif": "image/gif", ".webp": "image/webp"}.get(ext, "application/octet-stream")
        data = fpath.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self._cors()
        self.end_headers()
        self.wfile.write(data)

    # 前端 SPA 静态托管（打包后的 dist 目录）
    def _serve_spa(self, path):
        # 优先 backend/dist，其次 ../frontend/dist
        dist = Path(__file__).parent / "dist"
        if not dist.exists():
            dist = Path(__file__).parent.parent / "frontend" / "dist"
        # dist 不存在 → 返回 404 JSON
        if not dist.exists():
            return self._json(404, {"error": "frontend dist not built yet"})

        # 1. 根路径 → index.html
        if path == "/" or path == "":
            fpath = dist / "index.html"
            if not fpath.exists():
                return self._json(404, {"error": "index.html not found"})
            data = fpath.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self._cors()
            self.end_headers()
            self.wfile.write(data)
            return

        # 2. 子路径：尝试读文件
        fname = path.lstrip("/")
        fpath = dist / fname
        if fpath.exists() and fpath.is_file():
            ext = fpath.suffix.lower()
            mime = {".html": "text/html", ".js": "text/javascript", ".css": "text/css",
                    ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
                    ".svg": "image/svg+xml", ".woff": "font/woff", ".woff2": "font/woff2"}.get(ext, "application/octet-stream")
            data = fpath.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(data)))
            self._cors()
            self.end_headers()
            self.wfile.write(data)
            return

        # 3. SPA fallback：所有未知路径 → index.html（React Router 支持）
        index = dist / "index.html"
        if index.exists():
            data = index.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self._cors()
            self.end_headers()
            self.wfile.write(data)
            return

        return self._json(404, {"error": "not found"})

    # ===== 美食日记 =====
    def _diary_list(self, qs):
        conn = get_conn()
        sql = "SELECT * FROM cooking_logs"
        params = []
        if qs.get("recipe_name"):
            sql += " WHERE recipe_name LIKE ?"
            params.append(f"%{qs['recipe_name']}%")
        sql += " ORDER BY cooked_date DESC, id DESC"
        rows = conn.execute(sql, params).fetchall()
        conn.close()
        return self._json(200, [dict(r) for r in rows])

    def _diary_create_multipart(self):
        """简易 multipart/form-data 解析。"""
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return self._json(400, {"error": "empty body"})
        try:
            raw = self.rfile.read(length)
        except Exception as e:
            return self._json(400, {"error": f"read body: {e}"})

        ctype = self.headers.get("Content-Type", "")
        m = re.search(r'boundary=([^;]+)', ctype)
        if not m:
            return self._json(400, {"error": "no boundary"})
        boundary = m.group(1).strip()
        # boundary 在 body 中是 "--xxx" 形式
        delimiter = ("--" + boundary).encode()

        # 按 delimiter 切分
        chunks = raw.split(delimiter)
        # 去掉首尾空 chunk
        chunks = [c for c in chunks if c.strip() not in (b"", b"--", b"--\r\n")]

        fields = {}
        photo_data = None
        photo_name = None

        for chunk in chunks:
            # 去掉开头结尾的 \r\n
            if chunk.endswith(b"\r\n"):
                chunk = chunk[:-2]
            if b"\r\n\r\n" not in chunk:
                continue
            header_raw, body = chunk.split(b"\r\n\r\n", 1)
            header_str = header_raw.decode("utf-8", errors="ignore")

            name_m = re.search(r'name="([^"]+)"', header_str)
            if not name_m:
                continue
            field_name = name_m.group(1)

            file_m = re.search(r'filename="([^"]*)"', header_str)
            if file_m and file_m.group(1):
                photo_data = body
                photo_name = file_m.group(1)
            else:
                fields[field_name] = body.decode("utf-8", errors="ignore")

        if not fields.get("recipe_name"):
            return self._json(400, {"error": "缺少 recipe_name"})

        # 保存图片
        photo_path = None
        if photo_data and photo_name:
            ext = Path(photo_name).suffix.lower() or ".jpg"
            import time
            safe_name = f"cook_{int(time.time())}{ext}"
            (UPLOAD_DIR / safe_name).write_bytes(photo_data)
            photo_path = f"/uploads/{safe_name}"

        try:
            recipe_id = int(fields["recipe_id"]) if fields.get("recipe_id") else None
            cooked_date = fields.get("cooked_date") or date.today().isoformat()
            rating = int(fields.get("rating", 3))
            comment = fields.get("comment", "")
        except Exception as e:
            return self._json(400, {"error": f"field parse: {e}"})

        # 扣库存 + 写消耗记录
        conn = get_conn()
        ingredients_used = []
        if recipe_id:
            r = conn.execute("SELECT * FROM recipes WHERE id = ?", (recipe_id,)).fetchone()
            if r:
                needed = json.loads(r["ingredients"])
                for name, qty, unit in needed:
                    inv = conn.execute(
                        "SELECT * FROM ingredients WHERE name = ? AND unit = ?",
                        (name, unit),
                    ).fetchone()
                    if inv and inv["quantity"] >= qty:
                        new_qty = inv["quantity"] - qty
                        conn.execute("UPDATE ingredients SET quantity = ? WHERE id = ?", (new_qty, inv["id"]))
                        ingredients_used.append({"name": name, "qty": qty, "unit": unit, "deducted": True})
                        log_consume(name, inv["category"], qty, unit, "cooking",
                                    note=f"烹饪 {r['name']}", conn=conn)
                    else:
                        ingredients_used.append({"name": name, "qty": qty, "unit": unit, "deducted": False})

        conn.execute(
            """INSERT INTO cooking_logs
               (recipe_id, recipe_name, photo_path, cooked_date, rating, comment, ingredients_used, created_at)
               VALUES (?,?,?,?,?,?,?,?)""",
            (recipe_id, fields["recipe_name"], photo_path, cooked_date, rating, comment,
             json.dumps(ingredients_used, ensure_ascii=False), date.today().isoformat()),
        )
        conn.commit()
        new_id = conn.execute("SELECT last_insert_rowid() AS id").fetchone()["id"]
        conn.close()

        # 规则化评价
        used_count = sum(1 for x in ingredients_used if x["deducted"])
        total_count = len(ingredients_used)
        if total_count == 0:
            review = "记录成功，未来可关联菜谱使用食材。"
        elif used_count == total_count:
            review = f"完美！本次烹饪消耗了 {used_count} 种食材，库存利用充分。"
        elif used_count >= total_count * 0.5:
            review = f"不错！{used_count}/{total_count} 种食材来自库存。"
        else:
            review = f"本次仅 {used_count}/{total_count} 种食材来自库存，可考虑先消耗库存食材。"

        return self._json(200, {"id": new_id, "photo_path": photo_path, "review": review,
                                "ingredients_used": ingredients_used})

    def _diary_delete(self, cid):
        conn = get_conn()
        row = conn.execute("SELECT * FROM cooking_logs WHERE id = ?", (cid,)).fetchone()
        if not row:
            conn.close()
            return self._json(404, {"error": "记录不存在"})
        # 删除图片
        if row["photo_path"]:
            fpath = UPLOAD_DIR / Path(row["photo_path"]).name
            if fpath.exists():
                fpath.unlink()
        conn.execute("DELETE FROM cooking_logs WHERE id = ?", (cid,))
        conn.commit()
        conn.close()
        return self._json(200, {"ok": True})

    # ===== 建议接口 =====
    def _suggest(self, qs):
        category = qs.get("category", "其他")
        today = date.today()
        return self._json(200, {
            "shelf_days": CATEGORY_SUGGEST.get(category, CATEGORY_SUGGEST["其他"])["shelf_days"],
            "expiry_date": suggest_expiry(category, today),
            "storage_location": suggest_location(category),
        })

    # ===== 菜谱多关键词搜索 =====
    def _recipes_search(self, qs):
        q = qs.get("q", "").strip()
        conn = get_conn()
        rows = conn.execute("SELECT * FROM recipes").fetchall()
        conn.close()
        if not q:
            return self._json(200, [])
        # 按空格切多个关键词
        keywords = [k for k in re.split(r"[\s,，、]+", q) if k]

        results = []
        for r in rows:
            ing_names = [i[0] for i in json.loads(r["ingredients"])]
            text_all = r["name"] + " " + " ".join(ing_names) + " " + r["category"]
            hit_count = sum(1 for k in keywords if k in text_all)
            if hit_count == 0:
                continue
            # 相关度 = 命中关键词数 / 关键词总数 * 100
            relevance = round(hit_count / len(keywords) * 100)
            results.append({
                "id": r["id"],
                "name": r["name"],
                "category": r["category"],
                "taste": r["taste"],
                "difficulty": r["difficulty"],
                "cooking_time": r["cooking_time"],
                "ingredients": json.loads(r["ingredients"]),
                "steps": r["steps"],
                "relevance": relevance,
                "hit_count": hit_count,
            })
        results.sort(key=lambda x: -x["relevance"])
        return self._json(200, results)

    # ===== 吃掉 / 扔掉 =====
    def _consume_ingredient(self, iid, log_type):
        conn = get_conn()
        row = conn.execute("SELECT * FROM ingredients WHERE id = ?", (iid,)).fetchone()
        if not row:
            conn.close()
            return self._json(404, {"error": "食材不存在"})
        log_consume(row["name"], row["category"], row["quantity"], row["unit"], log_type,
                    note="吃掉" if log_type == "cooking" else "扔掉", conn=conn)
        conn.execute("DELETE FROM ingredients WHERE id = ?", (iid,))
        conn.commit()
        conn.close()
        label = "吃掉" if log_type == "cooking" else "扔掉"
        effect = "小猫获得经验" if log_type == "cooking" else "小猫活力降低"
        return self._json(200, {"ok": True, "action": label, "effect": effect})

    # ===== 自定义菜谱 =====
    def _recipe_create(self, body):
        name = body.get("name")
        if not name:
            return self._json(400, {"error": "缺少菜名"})
        ingredients = body.get("ingredients", [])
        if not isinstance(ingredients, list) or len(ingredients) == 0:
            return self._json(400, {"error": "至少需要 1 个食材"})
        # 校验每个食材格式 [name, qty, unit]
        norm = []
        for it in ingredients:
            if not isinstance(it, (list, tuple)) or len(it) < 3:
                return self._json(400, {"error": "食材格式应为 [名称, 数量, 单位]"})
            norm.append([str(it[0]), float(it[1]), str(it[2])])

        conn = get_conn()
        cur = conn.execute(
            """INSERT INTO recipes (name, category, taste, difficulty, cooking_time, ingredients, steps)
               VALUES (?,?,?,?,?,?,?)""",
            (
                name,
                body.get("category", "家常菜"),
                body.get("taste", "咸鲜"),
                int(body.get("difficulty", 1)),
                int(body.get("cooking_time", 15)),
                json.dumps(norm, ensure_ascii=False),
                body.get("steps", ""),
            ),
        )
        conn.commit()
        new_id = cur.lastrowid
        conn.close()
        return self._json(200, {"id": new_id, "name": name})

    def log_message(self, fmt, *args):
        print(f"[{self.log_date_time_string()}] {fmt % args}")


if __name__ == "__main__":
    import os, sys, traceback
    try:
        init_db()
        port = int(os.environ.get("PORT", 8000))
        server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
        print(f"FoodLoop 启动成功！")
        print(f"本机访问：http://127.0.0.1:{port}")
        print(f"局域网访问（手机）：http://本机IP:{port}")
        print(f"按 Ctrl+C 停止")
        print("-" * 50)
        server.serve_forever()
    except OSError as e:
        if "Address already in use" in str(e):
            print(f"\n[错误] 端口 {os.environ.get('PORT', 8000)} 已被占用。")
            print("可能上次 FoodLoop 还在后台运行，请关掉旧的黑窗口再试。")
        else:
            print(f"\n[错误] 启动失败：{e}")
        traceback.print_exc()
        input("\n按回车关闭...")
        sys.exit(1)
    except Exception as e:
        print(f"\n[错误] 未知异常：{e}")
        traceback.print_exc()
        input("\n按回车关闭...")
        sys.exit(1)
