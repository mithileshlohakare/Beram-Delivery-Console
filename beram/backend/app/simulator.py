import threading
from .db import SessionLocal
from .services import simulation_tick


class Simulator:
    """Backend-controlled loop. Admin starts/stops it through the API; the frontend only polls."""
    def __init__(self):
        self.interval = 3.0
        self.ticks = 0
        self.last = {}
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self.auto_assign = True

    @property
    def running(self):
        return self._thread is not None and self._thread.is_alive()

    def start(self, interval: float | None = None, auto_assign: bool = True):
        if interval:
            self.interval = interval
        self.auto_assign = auto_assign
        if self.running:
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, daemon=True)
        self._thread.start()

    def stop(self):
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=5)
        self._thread = None

    def _loop(self):
        while not self._stop.is_set():
            db = SessionLocal()
            try:
                self.last = simulation_tick(db, self.auto_assign)
                self.ticks += 1
            except Exception as e:  # keep loop alive, surface error in status
                db.rollback()
                self.last = {"error": str(e)}
            finally:
                db.close()
            self._stop.wait(self.interval)

    def status(self):
        return {"running": self.running, "interval_seconds": self.interval, "ticks": self.ticks,
                "auto_assign": self.auto_assign, "last_tick": self.last}


simulator = Simulator()
