import os
from sqlalchemy import create_engine
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

# Support PostgreSQL, fall back to SQLite inside the project directory for zero-config run
DATABASE_URL = os.getenv(
    "DATABASE_URL", 
    "sqlite:///C:/Users/Priyanshu Sharma/.gemini/antigravity-ide/scratch/speed-radar-enforcement/backend/radar_system.db"
)

# Fix for SQLite thread sharing if using SQLite
connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
