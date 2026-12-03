import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app import create_app


class TobaccoAppTestCase(unittest.TestCase):
    def setUp(self):
        self.tmpdir = tempfile.TemporaryDirectory()
        tmp_path = Path(self.tmpdir.name)
        self.app = create_app(db_path=tmp_path / "test.db", upload_dir=tmp_path / "uploads")
        self.app.config["TESTING"] = True
        self.client = self.app.test_client()

    def tearDown(self):
        self.tmpdir.cleanup()

    def signup(self, email="farmer1@example.com", password="password123", seed_demo=False):
        return self.client.post(
            "/api/auth/signup",
            json={
                "email": email,
                "password": password,
                "full_name": "Rama Rao",
                "village": "Ongole",
                "preferred_language": "te",
                "seed_demo": seed_demo,
            },
        )

    def test_auth_and_persistence(self):
        res = self.signup(seed_demo=True)
        self.assertEqual(res.status_code, 201)
        boot = self.client.get("/api/bootstrap")
        self.assertEqual(boot.status_code, 200)
        data = boot.get_json()
        self.assertGreaterEqual(len(data["farms"]), 2)
        self.assertGreaterEqual(len(data["expenses"]), 5)

        # Logout and login again — data must persist
        self.client.post("/api/auth/logout")
        self.assertEqual(self.client.get("/api/bootstrap").status_code, 401)
        login = self.client.post("/api/auth/login", json={"email": "farmer1@example.com", "password": "password123"})
        self.assertEqual(login.status_code, 200)
        boot2 = self.client.get("/api/bootstrap").get_json()
        self.assertEqual(len(boot2["farms"]), len(data["farms"]))

    def test_user_isolation(self):
        self.signup("usera@example.com", "secret123")
        farm_res = self.client.post("/api/farms", json={"name": "User A Farm", "area_acres": 3}).get_json()
        farm_id = farm_res["id"]

        # Switch to User B
        self.client.post("/api/auth/logout")
        self.signup("userb@example.com", "secret123")
        boot_b = self.client.get("/api/bootstrap").get_json()
        self.assertEqual(len(boot_b["farms"]), 0)
        # User B cannot edit or delete User A's farm
        del_res = self.client.delete(f"/api/farms/{farm_id}")
        self.assertEqual(del_res.status_code, 404)

    def test_crud_labour_production_sales_and_receipts(self):
        self.signup("farmer2@example.com", "secret123")
        farm = self.client.post("/api/farms", json={"name": "North Plot", "area_acres": 4}).get_json()
        season = self.client.post("/api/seasons", json={"name": "Rabi 2026", "start_date": "2026-10-01", "status": "Active"}).get_json()

        exp = self.client.post(
            "/api/expenses",
            json={
                "farm_id": farm["id"],
                "season_id": season["id"],
                "expense_date": "2026-12-01",
                "category": "Fertilizers",
                "description": "Potash 5 bags",
                "amount": 7500,
                "payment_method": "UPI",
            },
        )
        self.assertEqual(exp.status_code, 201)
        exp_id = exp.get_json()["id"]

        lab = self.client.post(
            "/api/labour_entries",
            json={
                "farm_id": farm["id"],
                "season_id": season["id"],
                "worker_name": "Suri Team",
                "work_date": "2026-12-01",
                "work_type": "Harvesting",
                "working_days": 2,
                "daily_wage": 1500,
                "payment_status": "Unpaid",
            },
        )
        self.assertEqual(lab.status_code, 201)
        lab_id = lab.get_json()["entry"]["id"]
        self.assertEqual(lab.get_json()["entry"]["total_wage"], 3000.0)

        paid = self.client.post(f"/api/labour_entries/{lab_id}/pay", json={"payment_date": "2026-12-02", "payment_method": "Cash"})
        self.assertEqual(paid.status_code, 200)
        self.assertEqual(paid.get_json()["entry"]["payment_status"], "Paid")

        prod = self.client.post(
            "/api/productions",
            json={
                "farm_id": farm["id"],
                "season_id": season["id"],
                "land_area_acres": 4,
                "planting_date": "2026-10-15",
                "harvest_date": "2026-12-01",
                "harvested_qty_kg": 8000,
                "dry_qty_kg": 1500,
                "grade": "F1",
            },
        )
        self.assertEqual(prod.status_code, 201)

        sale = self.client.post(
            "/api/sales",
            json={
                "farm_id": farm["id"],
                "season_id": season["id"],
                "sale_date": "2026-12-02",
                "buyer_name": "Tobacco Board",
                "quantity_kg": 1000,
                "price_per_kg": 260,
                "grade": "F1",
                "payment_status": "Paid",
                "payment_method": "Bank",
            },
        )
        self.assertEqual(sale.status_code, 201)
        self.assertEqual(sale.get_json()["total_amount"], 260000.0)

        # Receipt upload & fetch
        up = self.client.post(
            "/api/receipts/upload",
            data={
                "expense_id": exp_id,
                "title": "Potash Bill",
                "file": (io.BytesIO(b"%PDF-1.4 sample"), "potash.pdf"),
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(up.status_code, 201)
        rec_id = up.get_json()["id"]
        dl = self.client.get(f"/api/receipts/file/{rec_id}")
        self.assertEqual(dl.status_code, 200)
        dl.close()

        # Backup & Restore replace
        boot = self.client.get("/api/bootstrap").get_json()
        restore = self.client.post("/api/backup/restore", json={"mode": "replace", "data": boot})
        self.assertEqual(restore.status_code, 200)
        boot_after = self.client.get("/api/bootstrap").get_json()
        self.assertEqual(len(boot_after["expenses"]), 1)
        self.assertEqual(len(boot_after["sales"]), 1)


if __name__ == "__main__":
    unittest.main()
