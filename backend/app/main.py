import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.core.database import Base, engine
from app.api import routes

# Create database tables automatically
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Speed Radar Enforcement System",
    description="Production-grade AI speed detection, ALPR, and evidence vault management API.",
    version="1.0.0"
)

# CORS Policy configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Allow development access from Vite frontend
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount Static directory for serving vehicle violation images & license plate crops
STATIC_DIR = "C:/Users/Priyanshu Sharma/.gemini/antigravity-ide/scratch/speed-radar-enforcement/backend/static"
os.makedirs(STATIC_DIR, exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Register routes
app.include_router(routes.router, prefix="/api")

@app.on_event("startup")
async def startup_event():
    import asyncio
    from app.services.websocket import manager
    manager.loop = asyncio.get_running_loop()

@app.get("/")
def read_root():
    return {
        "status": "online",
        "service": "Speed Radar Enforcement System Backend",
        "version": "1.0.0",
        "docs": "/docs"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
