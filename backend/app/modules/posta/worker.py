"""Process that copies the mailboxes: python -m app.modules.posta.worker"""

import logging
import signal
import threading

from sqlalchemy import select

from app.worker_health import WorkerHeartbeat

from . import sync, trash
from .models import PostaMailbox, now

SERVICE = "posta-worker"
POLL_SECONDS = 15
logger = logging.getLogger(__name__)


class Worker:
    def __init__(self, sessions, stop: threading.Event):
        self.sessions, self.stop = sessions, stop
        self.heartbeat = WorkerHeartbeat(SERVICE)

    def alive(self) -> bool:
        self.heartbeat.touch()
        return not self.stop.is_set()

    def tick(self) -> None:
        self.heartbeat.touch()
        with self.sessions() as db:
            trash.purge_expired(db)
            due = (
                select(PostaMailbox.id)
                .where(
                    PostaMailbox.state.in_(("misura", "attiva")),
                    PostaMailbox.next_check_at <= now(),
                )
                .order_by(PostaMailbox.next_check_at)
            )
            identities = db.scalars(due).all()
        for identity in identities:
            if not self.alive():
                return
            try:
                with self.sessions() as db:
                    sync.run(db, db.get(PostaMailbox, identity), self.alive)
            except Exception:
                logger.exception("Casella %s: passaggio interrotto", identity)

    def run(self) -> None:
        while not self.stop.is_set():
            try:
                self.tick()
            except Exception:  # The database may be restarting: keep trying.
                logger.exception("Archivio posta: ciclo non riuscito")
            self.stop.wait(POLL_SECONDS)


def main() -> None:
    from app.core.database import SessionLocal
    from app.db import base  # noqa: F401 - registers the tables referenced by foreign keys

    logging.basicConfig(level=logging.INFO)
    stop = threading.Event()
    for name in (signal.SIGTERM, signal.SIGINT):
        signal.signal(name, lambda *_: stop.set())
    Worker(SessionLocal, stop).run()


if __name__ == "__main__":
    main()
