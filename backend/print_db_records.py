import os
import sys

# Make sure app path is in import path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from app.core.database import SessionLocal
from app.models.models import SpeedEvent, Violation, Vehicle

db = SessionLocal()
violations = db.query(Violation).all()
print(f"Total violations in DB: {len(violations)}")
for v in violations:
    event = db.query(SpeedEvent).filter(SpeedEvent.id == v.speed_event_id).first()
    vehicle = db.query(Vehicle).filter(Vehicle.id == event.vehicle_id).first() if event else None
    vehicle_type = vehicle.type if vehicle else "Unknown"
    speed = event.speed_measured if event else "Unknown"
    camera = event.camera_id if event else "Unknown"
    print(f"Violation ID: {v.id}, Timestamp: {v.timestamp}, Camera: {camera}, Vehicle: {vehicle_type}, Speed: {speed} km/h, Fine: {v.base_fine}")
    
db.close()
