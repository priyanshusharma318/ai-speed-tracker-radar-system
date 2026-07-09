# Deployment & Architecture Guide: Speed Radar Enforcement System

This document outlines instructions to package, deploy, configure, and scale the Speed Radar Enforcement System in a production microservice environment.

---

## 🏗️ Production Architecture

The production environment consists of containerized services running behind an Nginx ingress reverse-proxy.

```text
               ┌───────────────────────┐
               │    Nginx Reverse Proxy │ [Port 80/443 HTTPS]
               └───────────┬───────────┘
                           │
             ┌─────────────┴─────────────┐
             ▼                           ▼
 ┌───────────────────────┐   ┌───────────────────────┐
 │   Vite React App      │   │     FastAPI Server    │ [Port 8000]
 │   (Nginx Static Serv) │   └───────────┬───────────┘
 └───────────────────────┘               │
                                   ┌─────┴─────┐
                                   ▼           ▼
                             ┌───────────┐ ┌───────────┐
                             │PostgreSQL │ │   Redis   │ [PubSub/Cache]
                             └───────────┘ └───────────┘
```

---

## 📦 Docker Container Setup

The system includes a pre-configured `docker-compose.yml` for multi-container orchestration.

### Steps to Run Container Stack:
1. Ensure Docker Desktop and Docker Compose are installed.
2. Run the following command in the project root:
   ```bash
   docker-compose up --build -d
   ```
3. Initialize and seed the PostgreSQL database inside the running backend container:
   ```bash
   docker-compose exec backend python seed.py
   ```
4. Access the web dashboard at `http://localhost:3000`.

---

## 🔒 Security Hardening

### 1. Database Configuration
In production, change the default credentials in `docker-compose.yml` or load them via custom environments:
- Modify `POSTGRES_PASSWORD` with a secure key.
- Update `DATABASE_URL` in the `backend` environment.

### 2. HTTPS & TLS
Configure Nginx or an AWS Application Load Balancer to terminate TLS:
- Block all direct access to port `8000` (FastAPI) and `3000` (Vite) from the public internet.
- Only expose ports `80` (HTTP redirects) and `443` (HTTPS) with SSL certificates.

### 3. JWT Signing Secret
Set the `SECRET_KEY` environment variable in the backend environment. Do not use the default fallback key:
```bash
SECRET_KEY=9a48fdf81b84931a0e8bb9b1f092305882b489a8ef901b2a92a10
```

---

## 🚀 Microservice Scaling Suggestions
For heavy highway camera volumes:
- **FastAPI Uvicorn workers**: Scale the FastAPI process using multiple Gunicorn worker processes (`gunicorn app.main:app -w 4 -k uvicorn.workers.UvicornWorker`).
- **Postgres Indexing**: Keep indexes on `violations(timestamp)`, `license_plates(plate_text)`, and `speed_events(camera_id)`.
- **Redis Pub/Sub**: Implement a distributed broker where camera edge devices push raw speed telemetry directly into a Redis event queue. Dedicated Python background workers pick up events from the queue, execute YOLO/ALPR inferences, and write to PostgreSQL.
