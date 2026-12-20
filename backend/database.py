import os
import pathlib

from sqlalchemy import create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

# Local SQLite database file in the project root (next to README.md), whatever folder you start from.
# Set DATABASE_URL to use another file, e.g. DATABASE_URL=sqlite:///C:/data/migration.db
_DEFAULT_DB = pathlib.Path(__file__).resolve().parent.parent / "migration.db"
DATABASE_URL = os.environ.get("DATABASE_URL") or f"sqlite:///{_DEFAULT_DB.as_posix()}"

engine = create_engine(
    DATABASE_URL,
    # The migration runs in a background task while the UI polls, so allow cross-thread use
    # and wait for a lock instead of failing with "database is locked".
    connect_args={"check_same_thread": False, "timeout": 30},
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
