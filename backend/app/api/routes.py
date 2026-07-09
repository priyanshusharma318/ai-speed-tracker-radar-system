import io
import os
import json
import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, WebSocket, WebSocketDisconnect, Response, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import func
from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Image, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors

from app.core.database import get_db
from app.core import security
from app.models import models
from app.schemas import schemas
from app.services.websocket import manager
from app.ai.pipeline import TrafficCameraSimulation

router = APIRouter()

# Active camera simulators dictionary
camera_simulators = {}

def get_simulator(camera_id: str) -> TrafficCameraSimulation:
    if camera_id not in camera_simulators:
        camera_simulators[camera_id] = TrafficCameraSimulation(camera_id)
    return camera_simulators[camera_id]

# --- Real-Time Stream Endpoint ---
@router.get("/cameras/{camera_id}/stream")
def get_camera_stream(camera_id: str):
    sim = get_simulator(camera_id)
    def generator():
        while True:
            # Yield JPEG boundary frames for MJPEG streaming
            frame_bytes = sim.step()
            yield (b'--frame\r\n'
                   b'Content-Type: image/jpeg\r\n\r\n' + frame_bytes + b'\r\n')
            time.sleep(0.06) # ~15 FPS
    
    return StreamingResponse(generator(), media_type="multipart/x-mixed-replace; boundary=frame")

import time

# --- Authentication Endpoints ---
@router.post("/auth/login", response_model=schemas.Token)
def login(form_data: schemas.UserCreate, db: Session = Depends(get_db)):
    # Fallback to direct password check for simulated seed users
    user = db.query(models.User).filter(models.User.username == form_data.username).first()
    if not user or not security.verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token = security.create_access_token(data={"sub": user.username})
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "role": user.role.name,
        "full_name": user.full_name or user.username
    }

@router.get("/users/me", response_model=schemas.UserResponse)
def get_current_user_profile(current_user: models.User = Depends(security.get_current_user)):
    return current_user

# --- Camera Endpoints ---
@router.get("/cameras", response_model=List[schemas.CameraResponse])
def list_cameras(db: Session = Depends(get_db)):
    return db.query(models.Camera).all()

@router.post("/cameras", response_model=schemas.CameraResponse, dependencies=[Depends(security.RoleChecker(["Administrator"]))])
def register_camera(camera_in: schemas.CameraCreate, db: Session = Depends(get_db)):
    existing = db.query(models.Camera).filter(models.Camera.id == camera_in.id).first()
    if existing:
        raise HTTPException(status_code=400, detail="Camera ID already registered")
    
    db_cam = models.Camera(
        id=camera_in.id,
        serial_number=camera_in.serial_number,
        model=camera_in.model or "Edge-Radar-Cam-V2",
        ip_address=camera_in.ip_address,
        port=camera_in.port,
        location_id=camera_in.location_id,
        firmware_version="v2.14-Build89",
        status="online"
    )
    db.add(db_cam)
    db.commit()
    db.refresh(db_cam)
    return db_cam

@router.put("/cameras/{camera_id}", response_model=schemas.CameraResponse, dependencies=[Depends(security.RoleChecker(["Administrator"]))])
def update_camera(camera_id: str, camera_in: schemas.CameraUpdate, db: Session = Depends(get_db)):
    cam = db.query(models.Camera).filter(models.Camera.id == camera_id).first()
    if not cam:
        raise HTTPException(status_code=404, detail="Camera not found")
    
    for field, value in camera_in.dict(exclude_unset=True).items():
        setattr(cam, field, value)
        
    db.commit()
    db.refresh(cam)
    return cam

# --- Location Endpoints ---
@router.get("/locations", response_model=List[schemas.LocationResponse])
def list_locations(db: Session = Depends(get_db)):
    return db.query(models.Location).all()

@router.post("/locations", response_model=schemas.LocationResponse, dependencies=[Depends(security.RoleChecker(["Administrator"]))])
def create_location(location_in: schemas.LocationCreate, db: Session = Depends(get_db)):
    db_loc = models.Location(**location_in.dict())
    db.add(db_loc)
    db.commit()
    db.refresh(db_loc)
    return db_loc

# --- Violations Endpoints ---
@router.get("/violations", response_model=List[schemas.ViolationResponse])
def query_violations(
    status: Optional[str] = None,
    plate_text: Optional[str] = None,
    vehicle_type: Optional[str] = None,
    camera_id: Optional[str] = None,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(models.Violation).join(models.SpeedEvent)
    
    if status:
        query = query.filter(models.Violation.status == status)
    if plate_text:
        query = query.join(models.Vehicle).join(models.LicensePlate).filter(models.LicensePlate.plate_text.ilike(f"%{plate_text}%"))
    if vehicle_type:
        # Check if join to vehicle was already done, if not join
        if not plate_text:
            query = query.join(models.Vehicle)
        query = query.filter(models.Vehicle.type == vehicle_type)
    if camera_id:
        query = query.filter(models.SpeedEvent.camera_id == camera_id)
    if start_date:
        dt = datetime.datetime.fromisoformat(start_date)
        query = query.filter(models.Violation.timestamp >= dt)
    if end_date:
        dt = datetime.datetime.fromisoformat(end_date)
        query = query.filter(models.Violation.timestamp <= dt)
        
    return query.order_by(models.Violation.timestamp.desc()).all()

@router.get("/violations/{id}", response_model=schemas.ViolationResponse)
def get_violation_details(id: int, db: Session = Depends(get_db)):
    violation = db.query(models.Violation).filter(models.Violation.id == id).first()
    if not violation:
        raise HTTPException(status_code=404, detail="Violation record not found")
    return violation

@router.put("/violations/{id}/review", response_model=schemas.ViolationResponse, dependencies=[Depends(security.RoleChecker(["Officer", "Supervisor", "Administrator"]))])
def review_violation(
    id: int, 
    review: schemas.ViolationUpdate, 
    db: Session = Depends(get_db), 
    current_user: models.User = Depends(security.get_current_user)
):
    violation = db.query(models.Violation).filter(models.Violation.id == id).first()
    if not violation:
        raise HTTPException(status_code=404, detail="Violation record not found")
    
    violation.status = review.status
    violation.officer_comments = review.officer_comments
    violation.reviewer_id = current_user.id
    violation.review_timestamp = datetime.datetime.utcnow()

    # Log review activity
    audit_log = models.AuditLog(
        action="REVIEW_VIOLATION",
        target_type="violation",
        target_id=str(id),
        user_id=current_user.id,
        details=f"Violation status updated to {review.status}. Comment: {review.officer_comments}"
    )
    db.add(audit_log)
    db.commit()
    db.refresh(violation)
    return violation

@router.get("/violations/{id}/pdf")
def export_violation_pdf(id: int, db: Session = Depends(get_db)):
    violation = db.query(models.Violation).filter(models.Violation.id == id).first()
    if not violation:
        raise HTTPException(status_code=404, detail="Violation record not found")

    # Generate PDF in-memory
    pdf_buffer = io.BytesIO()
    doc = SimpleDocTemplate(pdf_buffer, pagesize=letter, rightMargin=40, leftMargin=40, topMargin=40, bottomMargin=40)
    
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        name='TitleStyle',
        parent=styles['Heading1'],
        fontName='Helvetica-Bold',
        fontSize=20,
        textColor=colors.HexColor('#1e293b'),
        spaceAfter=15
    )
    section_style = ParagraphStyle(
        name='SectionStyle',
        parent=styles['Heading2'],
        fontName='Helvetica-Bold',
        fontSize=14,
        textColor=colors.HexColor('#0f172a'),
        spaceBefore=10,
        spaceAfter=10
    )
    body_style = ParagraphStyle(
        name='BodyStyle',
        parent=styles['Normal'],
        fontName='Helvetica',
        fontSize=10,
        leading=14,
        textColor=colors.HexColor('#334155')
    )
    hash_style = ParagraphStyle(
        name='HashStyle',
        parent=styles['Normal'],
        fontName='Courier',
        fontSize=8,
        textColor=colors.HexColor('#64748b')
    )

    story = []

    # Title
    story.append(Paragraph("OFFICIAL EVIDENCE AND TRAFFIC VIOLATION REPORT", title_style))
    story.append(Paragraph(f"<b>Tamper-Proof ID:</b> {violation.tamper_proof_id}", hash_style))
    story.append(Spacer(1, 15))

    # Event telemetry table
    event = violation.speed_event
    camera = event.camera
    location = camera.location if camera else None
    loc_name = location.name if location else "Unknown Location"
    road_name = location.road_name if location else "N/A"
    speed_limit = location.speed_limit if location else 60.0

    vehicle = event.vehicle
    plate = vehicle.license_plates[0].plate_text if vehicle and vehicle.license_plates else "NO-PLATE"

    data = [
        [Paragraph("<b>Violation Ref:</b>", body_style), Paragraph(f"#{violation.id}", body_style),
         Paragraph("<b>Date & Time:</b>", body_style), Paragraph(violation.timestamp.strftime('%Y-%m-%d %H:%M:%S UTC'), body_style)],
        [Paragraph("<b>Measured Speed:</b>", body_style), Paragraph(f"{event.speed_measured} km/h", body_style),
         Paragraph("<b>Allowed Speed:</b>", body_style), Paragraph(f"{speed_limit} km/h", body_style)],
        [Paragraph("<b>Overspeed Amount:</b>", body_style), Paragraph(f"+{violation.overspeed_amount} km/h", body_style),
         Paragraph("<b>Lane Number:</b>", body_style), Paragraph(f"Lane {event.lane_number}", body_style)],
        [Paragraph("<b>Vehicle Type:</b>", body_style), Paragraph(vehicle.type if vehicle else "N/A", body_style),
         Paragraph("<b>License Plate:</b>", body_style), Paragraph(plate, body_style)],
        [Paragraph("<b>Location:</b>", body_style), Paragraph(f"{loc_name} ({road_name})", body_style),
         Paragraph("<b>Review Status:</b>", body_style), Paragraph(violation.status, body_style)]
    ]
    
    t = Table(data, colWidths=[110, 150, 110, 150])
    t.setStyle(TableStyle([
        ('GRID', (0,0), (-1,-1), 0.5, colors.HexColor('#e2e8f0')),
        ('BACKGROUND', (0,0), (0,-1), colors.HexColor('#f8fafc')),
        ('BACKGROUND', (2,0), (2,-1), colors.HexColor('#f8fafc')),
        ('PADDING', (0,0), (-1,-1), 6),
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
    ]))
    story.append(t)
    story.append(Spacer(1, 15))

    # Evidence photos section
    story.append(Paragraph("Photographic Evidence Capture", section_style))
    evidence_images = []
    
    # Try inserting vehicle photo & plate photo if they exist on disk
    photo_ev = db.query(models.Evidence).filter(models.Evidence.violation_id == violation.id, models.Evidence.type == "vehicle_photo").first()
    plate_ev = db.query(models.Evidence).filter(models.Evidence.violation_id == violation.id, models.Evidence.type == "plate_photo").first()

    evidence_table_data = []
    if photo_ev and os.path.exists("C:/Users/Priyanshu Sharma/.gemini/antigravity-ide/scratch/speed-radar-enforcement/backend" + photo_ev.file_path):
        full_p = "C:/Users/Priyanshu Sharma/.gemini/antigravity-ide/scratch/speed-radar-enforcement/backend" + photo_ev.file_path
        try:
            img = Image(full_p, width=280, height=210)
            evidence_table_data.append([img])
        except Exception:
            evidence_table_data.append([Paragraph("[Error rendering full vehicle image]", body_style)])
            
    if plate_ev and os.path.exists("C:/Users/Priyanshu Sharma/.gemini/antigravity-ide/scratch/speed-radar-enforcement/backend" + plate_ev.file_path):
        full_plate = "C:/Users/Priyanshu Sharma/.gemini/antigravity-ide/scratch/speed-radar-enforcement/backend" + plate_ev.file_path
        try:
            p_img = Image(full_plate, width=150, height=50)
            evidence_table_data.append([Paragraph("<b>License Plate Recognition Crop:</b>", body_style), p_img])
        except Exception:
            evidence_table_data.append([Paragraph("[Error rendering plate crop]", body_style)])

    if evidence_table_data:
        et = Table(evidence_table_data)
        et.setStyle(TableStyle([
            ('ALIGN', (0,0), (-1,-1), 'CENTER'),
            ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
            ('BOTTOMPADDING', (0,0), (-1,-1), 10),
        ]))
        story.append(et)
    
    story.append(Spacer(1, 15))
    
    # Audit log / Signature
    story.append(Paragraph("Officer Verification & Audit Log", section_style))
    comments = violation.officer_comments or "No comments recorded."
    reviewer_name = violation.reviewer.full_name if violation.reviewer else "Not Reviewed"
    review_date = violation.review_timestamp.strftime('%Y-%m-%d %H:%M:%S UTC') if violation.review_timestamp else "N/A"
    
    story.append(Paragraph(f"<b>Reviewing Officer:</b> {reviewer_name}", body_style))
    story.append(Paragraph(f"<b>Review Date:</b> {review_date}", body_style))
    story.append(Paragraph(f"<b>Officer Statement/Comments:</b> {comments}", body_style))
    
    # Build document
    doc.build(story)
    pdf_buffer.seek(0)

    # Return PDF response
    response = Response(pdf_buffer.read(), media_type="application/pdf")
    response.headers["Content-Disposition"] = f"attachment; filename=evidence_packet_{violation.id}.pdf"
    return response

# --- Real-Time Analytics Endpoint ---
@router.get("/analytics/summary")
def get_analytics_summary(db: Session = Depends(get_db)):
    total_violations = db.query(models.Violation).count()
    pending_violations = db.query(models.Violation).filter(models.Violation.status == "Pending").count()
    approved_violations = db.query(models.Violation).filter(models.Violation.status == "Approved").count()
    
    # Average speed of overspeed violators
    avg_speed = db.query(func.avg(models.SpeedEvent.speed_measured)).join(models.Violation).scalar() or 0
    
    # Top 3 speeding locations
    top_locations = db.query(
        models.Location.name,
        func.count(models.Violation.id).label("count")
    ).select_from(models.Violation).join(models.SpeedEvent).join(models.Camera).join(models.Location).group_by(models.Location.name).order_by(func.count(models.Violation.id).desc()).limit(3).all()
    
    top_loc_list = [{"name": loc[0], "count": loc[1]} for loc in top_locations]

    # Vehicle type distribution
    vehicle_dist = db.query(
        models.Vehicle.type,
        func.count(models.Violation.id).label("count")
    ).select_from(models.Violation).join(models.SpeedEvent).join(models.Vehicle).group_by(models.Vehicle.type).all()
    
    vehicle_dist_list = [{"type": dist[0], "count": dist[1]} for dist in vehicle_dist]

    # Hourly speed violations trend (last 24 hours)
    # Grouping by hour of day
    hourly_data = db.query(
        func.strftime('%H', models.Violation.timestamp).label("hour"),
        func.count(models.Violation.id).label("count")
    ).group_by("hour").all() if db.bind.name == 'sqlite' else db.query(
        func.extract('hour', models.Violation.timestamp).label("hour"),
        func.count(models.Violation.id).label("count")
    ).group_by("hour").all()
    
    hourly_trends = [{"hour": f"{int(h[0]):02d}:00", "count": h[1]} for h in hourly_data]
    # Sort hourly trends
    hourly_trends.sort(key=lambda x: x["hour"])

    return {
        "total_violations": total_violations,
        "pending_violations": pending_violations,
        "approved_violations": approved_violations,
        "average_violator_speed": round(avg_speed, 1),
        "top_locations": top_loc_list,
        "vehicle_distribution": vehicle_dist_list,
        "hourly_trends": hourly_trends
    }

# --- Settings Endpoints ---
@router.get("/settings", response_model=List[schemas.SettingsResponse])
def get_settings(db: Session = Depends(get_db)):
    return db.query(models.Settings).all()

@router.put("/settings/{key}", response_model=schemas.SettingsResponse, dependencies=[Depends(security.RoleChecker(["Administrator"]))])
def update_setting(key: str, setting_in: schemas.SettingsUpdate, db: Session = Depends(get_db)):
    sett = db.query(models.Settings).filter(models.Settings.key == key).first()
    if not sett:
        raise HTTPException(status_code=404, detail="Setting not found")
    
    sett.value = setting_in.value
    db.commit()
    db.refresh(sett)
    return sett

# --- Audit Logs Endpoint ---
@router.get("/audit-logs", response_model=List[schemas.AuditLogResponse], dependencies=[Depends(security.RoleChecker(["Administrator", "Supervisor"]))])
def get_audit_logs(db: Session = Depends(get_db)):
    return db.query(models.AuditLog).order_by(models.AuditLog.timestamp.desc()).all()

# --- Manual Edge Violation Ingest Endpoint ---
@router.post("/violations/manual", response_model=schemas.ViolationResponse)
def create_manual_violation(viol_in: schemas.ManualViolationCreate, db: Session = Depends(get_db)):
    import base64
    import hashlib
    
    # Save vehicle details
    db_vehicle = models.Vehicle(
        type=viol_in.vehicle_type,
        color="Gray",
        confidence=0.98,
        first_seen=datetime.datetime.utcnow() - datetime.timedelta(seconds=2),
        last_seen=datetime.datetime.utcnow()
    )
    db.add(db_vehicle)
    db.flush()

    # Generate unique filenames
    violation_id_temp = int(time.time() * 1000)
    photo_name = f"violation_manual_{violation_id_temp}_full.jpg"
    crop_name = f"plate_manual_{violation_id_temp}.jpg"
    
    evidence_dir = "C:/Users/Priyanshu Sharma/.gemini/antigravity-ide/scratch/speed-radar-enforcement/backend/static/evidence"
    os.makedirs(evidence_dir, exist_ok=True)
    
    photo_path = os.path.join(evidence_dir, photo_name)
    crop_path = os.path.join(evidence_dir, crop_name)

    # Helper function inside
    def decode_and_save(b64_data, path):
        if "," in b64_data:
            b64_data = b64_data.split(",")[1]
        raw_data = base64.b64decode(b64_data)
        with open(path, "wb") as f:
            f.write(raw_data)
        f_hash = hashlib.sha256(raw_data).hexdigest()
        return f_hash, len(raw_data)

    try:
        photo_hash, photo_size = decode_and_save(viol_in.full_photo_base64, photo_path)
        plate_hash, plate_size = decode_and_save(viol_in.plate_photo_base64, crop_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid base64 image data: {str(e)}")

    # Save License Plate
    db_plate = models.LicensePlate(
        plate_text=viol_in.plate_text,
        plate_country="US",
        plate_state="CA",
        ocr_confidence=0.95,
        crop_image_url=f"/static/evidence/{crop_name}",
        vehicle_id=db_vehicle.id
    )
    db.add(db_plate)
    db.flush()

    # Save Speed Event
    raw_radar_data = {
        "radar_sensor": "Edge-Mobile-Client-Radar",
        "signal_strength_db": 58.0
    }
    db_event = models.SpeedEvent(
        speed_measured=round(viol_in.speed_measured, 1),
        radar_confidence=0.95,
        camera_id=viol_in.camera_id,
        lane_number=viol_in.lane_number,
        raw_readings_json=raw_radar_data,
        vehicle_id=db_vehicle.id
    )
    db.add(db_event)
    db.flush()

    # Create Tamper-Proof Cryptographic ID
    hash_payload = f"{viol_in.camera_id}-{viol_in.plate_text}-{viol_in.speed_measured}-{time.time()}"
    tamper_hash = hashlib.sha256(hash_payload.encode()).hexdigest()

    # Query speed limit from location of camera or set default
    speed_limit = 60.0
    cam = db.query(models.Camera).filter(models.Camera.id == viol_in.camera_id).first()
    if cam and cam.location:
        speed_limit = cam.location.speed_limit

    # Calculate fine brackets
    overspeed = round(viol_in.speed_measured - speed_limit, 1)
    if overspeed > 30:
        fine = 250.0
    elif overspeed > 15:
        fine = 180.0
    else:
        fine = 120.0

    db_violation = models.Violation(
        overspeed_amount=overspeed,
        base_fine=fine,
        status="Pending",
        tamper_proof_id=tamper_hash,
        speed_event_id=db_event.id,
        timestamp=datetime.datetime.utcnow()
    )
    db.add(db_violation)
    db.flush()

    # Save Evidence models
    db_evidence_photo = models.Evidence(
        type="vehicle_photo",
        file_path=f"/static/evidence/{photo_name}",
        file_hash=photo_hash,
        file_size_bytes=photo_size,
        mime_type="image/jpeg",
        violation_id=db_violation.id
    )
    db_evidence_plate = models.Evidence(
        type="plate_photo",
        file_path=f"/static/evidence/{crop_name}",
        file_hash=plate_hash,
        file_size_bytes=plate_size,
        mime_type="image/jpeg",
        violation_id=db_violation.id
    )
    db.add(db_evidence_photo)
    db.add(db_evidence_plate)
    db.commit()
    db.refresh(db_violation)

    # Broadcast WebSocket alert
    alert_payload = {
        "event": "violation_detected",
        "data": {
            "id": db_violation.id,
            "timestamp": db_violation.timestamp.isoformat(),
            "camera_id": viol_in.camera_id,
            "speed_measured": round(viol_in.speed_measured, 1),
            "speed_limit": speed_limit,
            "overspeed": overspeed,
            "fine": fine,
            "vehicle_type": viol_in.vehicle_type,
            "plate_text": viol_in.plate_text,
            "plate_crop": db_plate.crop_image_url,
            "full_photo": db_evidence_photo.file_path,
            "lane": viol_in.lane_number,
            "tamper_id": tamper_hash
        }
    }
    
    import asyncio
    if manager.loop:
        asyncio.run_coroutine_threadsafe(manager.broadcast(alert_payload), manager.loop)

    return db_violation

# --- WebSockets Streaming alerts ---
@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            # Maintain active connection
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)

# --- Mobile Stream Upload Channel ---
@router.websocket("/ws/upload_stream/{camera_id}")
async def upload_stream_websocket(websocket: WebSocket, camera_id: str):
    await websocket.accept()
    sim = get_simulator(camera_id)
    try:
        while True:
            # Receive binary frame bytes from browser
            data = await websocket.receive_bytes()
            # Update the simulator's frame state
            sim.uploaded_frame = data
            sim.is_client_streaming = True
            sim.last_uploaded_frame_time = time.time()
    except WebSocketDisconnect:
        pass
    finally:
        sim.is_client_streaming = False
