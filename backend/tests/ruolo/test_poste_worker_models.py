"""The Poste worker writes the outbox without the API: its own imports must be enough."""

import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
WORKER_WRITE = """
from uuid import uuid4
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
import worker_runner
from app.modules.ruolo.poste_dispatch_models import PosteDispatchItem
tables = PosteDispatchItem.metadata.tables
targets = {key.target_fullname.rsplit(".", 1)[0] for t in tables.values() for key in t.foreign_keys}
assert targets <= set(tables), targets - set(tables)
engine = create_engine("sqlite://")
PosteDispatchItem.__table__.create(engine)
with Session(engine) as db:
    for source in ("batch_item_id", "scarichi_notice_id", "riordino_contact_id"):
        item = PosteDispatchItem(
            lot_id=uuid4(), notice_number="1", shipment_name="GAIA 1",
            status="address_pending", recipient={}, artifact_sha256="x", artifact_size=1,
            **{source: uuid4()},
        )
        db.add(item)
        db.commit()
        item.status = "address_ok"
        db.commit()
        print(source, item.status)
"""


def test_worker_imports_are_enough_to_write_an_item():
    env = {
        **os.environ,
        "PYTHONPATH": os.pathsep.join(
            [str(ROOT / "backend"), str(ROOT / "modules/elaborazioni/worker")]
        ),
        "DATABASE_URL": "sqlite://",
        "JWT_SECRET_KEY": "synthetic-worker-import-check-only",
        "CREDENTIAL_MASTER_KEY": "MDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDA=",
    }
    done = subprocess.run(
        [sys.executable, "-c", WORKER_WRITE], env=env, capture_output=True, text=True, check=False
    )
    assert done.returncode == 0, done.stderr[-2000:]
    assert done.stdout.split()[-6:] == [
        "batch_item_id", "address_ok", "scarichi_notice_id", "address_ok",
        "riordino_contact_id", "address_ok",
    ]  # fmt: skip
