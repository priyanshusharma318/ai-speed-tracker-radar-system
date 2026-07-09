import os
import sys
import cv2
import numpy as np

# Make sure app path is in import path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from app.core.database import SessionLocal, Base, engine
from app.ai.pipeline import RealCameraSpeedDetector

def test_run():
    db = SessionLocal()
    video_path = "static/evidence/sample_highway.mp4"
    if not os.path.exists(video_path):
        print(f"Error: {video_path} does not exist.")
        return
        
    print("Initializing RealCameraSpeedDetector...")
    detector = RealCameraSpeedDetector(video_path, "CAM-001")
    
    print("Processing first 150 frames...")
    detected_any = False
    for frame_idx in range(150):
        # We pass speed limit = 30.0
        frame_bytes = detector.process_frame(db, 30.0)
        
        # Check active tracks
        active_tracks = [t for t in detector.tracks.values()]
        if active_tracks:
            print(f"Frame {frame_idx}: Active tracks: {[t['id'] for t in active_tracks]}")
            detected_any = True
            for t in active_tracks:
                if t['speed'] is not None:
                    print(f"  Track {t['id']} speed: {t['speed']} km/h")
                    
    # Query any violations from database
    from app.models.models import Violation, SpeedEvent, Vehicle
    violations = db.query(Violation).all()
    print("\n--- VIOLATIONS IN DB ---")
    for v in violations:
        event = db.query(SpeedEvent).filter(SpeedEvent.id == v.speed_event_id).first()
        vehicle = db.query(Vehicle).filter(Vehicle.id == event.vehicle_id).first() if event else None
        vehicle_type = vehicle.type if vehicle else "Unknown"
        speed = event.speed_measured if event else "Unknown"
        print(f"Violation ID: {v.id}, Vehicle: {vehicle_type}, Speed: {speed} km/h, AI Status: {v.status}, Reason: '{v.officer_comments}'")
        
    detector.close()
    db.close()
    
    if detected_any:
        print("\nTest passed! Vehicles were successfully tracked.")
    else:
        print("\nNo vehicles were tracked. We might need to adjust parameters or check the video file.")

if __name__ == "__main__":
    test_run()
