<<<<<<< HEAD
# AI Speed Radar Enforcement System 🚨

A production-grade, full-stack Speed Radar Enforcement application built for police departments. The system simulates a real-time AI computer vision and Doppler radar tracking pipeline that detects speeding vehicles, captures license plates via ALPR/OCR, writes tamper-proof hashes, and logs legal violation evidence packets.

---

## 🛠️ Technology Stack
- **Frontend**: React + TypeScript + Tailwind CSS + Recharts (Timeline analytics) + Leaflet (Interactive camera coordinate mapping)
- **Backend**: FastAPI (Python) + PostgreSQL + Redis + WebSockets (Real-time sirens and updates) + SQLAlchemy
- **AI Core (Simulation & Edge Stub)**: OpenCV drawing frame pipelines simulating YOLO/ALPR trackers and Doppler K-Band frequency shifts.
- **Docker Compose**: Containerized multi-service setup.

---

## 📂 Project Structure
```text
speed-radar-enforcement/
├── backend/
│   ├── app/
│   │   ├── ai/
│   │   │   └── pipeline.py     # OpenCV vehicle detector & radar simulator
│   │   ├── api/
│   │   │   └── routes.py       # REST API endpoints & WS event channels
│   │   ├── core/
│   │   │   ├── database.py     # SQLAlchemy config (Postgres/SQLite fallback)
│   │   │   └── security.py     # JWT issuing & Role-Based Security dependencies
│   │   ├── models/
│   │   │   └── models.py       # Full relational DB schema models
│   │   ├── schemas/
│   │   │   └── schemas.py      # Pydantic validation structures
│   │   └── main.py             # FastAPI entrypoint (static directories, CORS)
│   ├── static/
│   │   └── evidence/           # Crop images & vehicle telemetry snapshots
│   ├── Dockerfile
│   ├── requirements.txt
│   └── seed.py                 # Database reset & officer/admin presets seeder
├── frontend/
│   ├── src/
│   │   ├── App.tsx             # Complete React UI dashboard, logs, charts
│   │   ├── index.css           # Tailwind style declarations & Leaflet dark filters
│   │   └── main.tsx            # React DOM mounting entry point
│   ├── index.html              # Leaflet CSS import & favicon siren
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── tsconfig.json
│   └── vite.config.ts          # Vite configuration with backend reverse proxy
├── docker-compose.yml          # Postgres + Redis + FastAPI + Vite configurations
├── deployment_guide.md
├── user_manual.md
└── admin_manual.md
```

---

## 🚀 Quick Start (Local Setup)

### Prerequisites
- Python 3.10+
- Node.js 18+

### Step 1: Initialize Backend
1. Open a terminal inside the `backend/` directory:
   ```bash
   pip install -r requirements.txt
   ```
2. Seed the database (creates roles, users, location limits, and system parameters):
   ```bash
   python seed.py
   ```
3. Start the FastAPI development server:
   ```bash
   uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
   ```

### Step 2: Initialize Frontend
1. Open a new terminal inside the `frontend/` directory:
   ```bash
   npm install
   ```
2. Launch the Vite development server:
   ```bash
   npm run dev
   ```
3. Open `http://localhost:3000` in your web browser.

---

## 🔐 Authorized Credentials
Log in using one of the following shift officer details:
- **Administrator**: `admin` / `admin123`
- **Supervisor**: `supervisor` / `supervisor123`
- **Officer**: `officer` / `officer123`

---

## 💡 Key Features Demonstration
1. **Live Camera Feed**: Change between `CAM-001` and `CAM-002` to see moving vehicles, green bounding boxes, dynamic speed measurements, and overspeed alerts.
2. **Real-time websocket alarms**: When a vehicle crosses the red Doppler line exceeding the limit, a loud siren notification flashes across the top page allowing instant ticket review.
3. **Evidence PDF Exports**: In the *Violation Logs* panel, select "PDF Download" to pull a ReportLab generated, signature-ready evidence folder with cropped plate image, vehicle coordinates, and immutable SHA-256 integrity hashes.
=======
# ai-speed-tracker-radar-system
>>>>>>> ebea62e2cf6d347b6a930bc1bc504cb2d23df0d5
