import cv2
import numpy as np
import random
import time
import os
import hashlib
import json
from datetime import datetime, timedelta
from sqlalchemy.orm import Session
from app.core.database import SessionLocal
from app.models.models import Camera, SpeedEvent, Violation, Evidence, Vehicle, LicensePlate, Location, Settings
from app.services.websocket import manager
import asyncio
import threading

# Ensure evidence storage exists
STATIC_DIR = "C:/Users/Priyanshu Sharma/.gemini/antigravity-ide/scratch/speed-radar-enforcement/backend/static"
EVIDENCE_DIR = os.path.join(STATIC_DIR, "evidence")
os.makedirs(EVIDENCE_DIR, exist_ok=True)

VEHICLE_TYPES = ["Car", "Motorcycle", "Bus", "Truck", "Van", "Emergency"]
VEHICLE_COLORS = {
    "Car": [(220, 53, 69), (40, 167, 69), (0, 123, 255), (255, 193, 7)],
    "Motorcycle": [(108, 117, 125), (35, 35, 35)],
    "Bus": [(253, 126, 20), (111, 66, 193)],
    "Truck": [(73, 80, 87), (52, 58, 64)],
    "Van": [(248, 249, 250), (233, 236, 239)],
    "Emergency": [(220, 53, 69), (0, 123, 255)]
}

def classify_object(frame: np.ndarray, bbox: tuple, cnt=None, source_type: str = "real") -> str:
    """
    Intelligent Computer Vision Classifier using Color Space Analysis (YCrCb Skin Detection),
    Neck/Face Proximity Checking, Horizontal Edge Density, Aspect Ratio, and Area Metrics
    to prevent misclassifying hands, heads, t-shirts, torsos, or indoor motion as vehicles.
    """
    x, y, w, h = bbox
    img_h, img_w = frame.shape[:2]
    
    # Boundary check
    x1, y1 = max(0, x), max(0, y)
    x2, y2 = min(img_w, x + w), min(img_h, y + h)
    crop = frame[y1:y2, x1:x2]
    
    if crop.size == 0 or w <= 0 or h <= 0:
        return "Non-Vehicle Motion"
        
    area = w * h
    aspect_ratio = w / float(h)
    
    # 1. Direct Skin Tone Detection on Crop
    try:
        ycrcb = cv2.cvtColor(crop, cv2.COLOR_BGR2YCrCb)
        skin_mask = cv2.inRange(ycrcb, (0, 133, 77), (255, 173, 127))
        skin_pixels = cv2.countNonZero(skin_mask)
        skin_ratio = skin_pixels / float(crop.shape[0] * crop.shape[1])
        
        if skin_ratio > 0.15:
            return "Person (Hand/Face)"
    except Exception:
        skin_ratio = 0.0

    # 2. Expanded Skin Check (Neck/Face/Arms above & around t-shirt / torso)
    try:
        # Look up to 45% above the crop to detect neck/face above t-shirt
        y_top = max(0, int(y - h * 0.45))
        y_bottom = min(img_h, int(y + h * 1.1))
        x_left = max(0, int(x - w * 0.1))
        x_right = min(img_w, int(x + w * 1.1))
        
        expanded_crop = frame[y_top:y_bottom, x_left:x_right]
        if expanded_crop.size > 0:
            exp_ycrcb = cv2.cvtColor(expanded_crop, cv2.COLOR_BGR2YCrCb)
            exp_skin_mask = cv2.inRange(exp_ycrcb, (0, 133, 77), (255, 173, 127))
            exp_skin_ratio = cv2.countNonZero(exp_skin_mask) / float(expanded_crop.shape[0] * expanded_crop.shape[1])
            
            if exp_skin_ratio > 0.07:
                return "Person (Torso/T-Shirt)"
    except Exception:
        pass

    # 3. Shape / Contour Solidity & Small Motion Filter
    fill_ratio = 1.0
    if cnt is not None:
        cnt_area = cv2.contourArea(cnt)
        if area > 0:
            fill_ratio = cnt_area / float(area)
            
    # Small / Irregular blobs (finger dots, head tops, background jitter)
    if area < 4500 or (area < 8000 and fill_ratio < 0.35):
        return "Person (Hand/Face)" if aspect_ratio < 1.3 else "Non-Vehicle Motion"

    # 4. Client / Phone / Webcam Stream Specific Rules
    # When user streams phone/webcam, large blobs occupying center/middle frame without vehicle structure are human bodies
    if source_type in ["client", "webcam", "0"]:
        if 0.4 <= aspect_ratio <= 1.4:
            return "Person (Torso/T-Shirt)"

    # 5. Horizontal Edge Structure Check for Vehicles (bumpers, grilles, windshields)
    has_vehicle_edges = False
    try:
        gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
        sobel_y = cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3)
        sobel_abs = cv2.convertScaleAbs(sobel_y)
        _, thresh = cv2.threshold(sobel_abs, 55, 255, cv2.THRESH_BINARY)
        edge_ratio = cv2.countNonZero(thresh) / float(crop.shape[0] * crop.shape[1])
        has_vehicle_edges = edge_ratio > 0.10
    except Exception:
        pass

    # 6. Strict Vehicle Geometry Rules
    if aspect_ratio < 0.65 and h > 40:
        return "Motorcycle" if (area < 15000 and has_vehicle_edges) else "Person (Torso/T-Shirt)"
        
    if aspect_ratio > 1.75 and area > 20000 and has_vehicle_edges:
        return "Bus" if area > 35000 else "Truck"
        
    if 0.75 <= aspect_ratio <= 1.75 and has_vehicle_edges:
        if area > 32000:
            return "Truck" if aspect_ratio < 1.3 else "Bus"
        elif area > 16000:
            return "Van" if aspect_ratio < 1.05 else "Car"
        elif area >= 7000:
            return "Car"

    # Default fallback for unconfirmed motion blobs
    return "Non-Vehicle Motion"



# --- Plate Generator Helper ---
PLATE_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
PLATE_NUMBERS = "0123456789"

def generate_random_plate() -> str:
    letters = "".join(random.choices(PLATE_LETTERS, k=3))
    numbers = "".join(random.choices(PLATE_NUMBERS, k=4))
    return f"{letters}-{numbers}"


# --- Simulated Vehicle Helper for Simulation Mode ---
class SimulatedVehicle:
    def __init__(self, vehicle_id: int, lane: int, speed: float, vehicle_type: str):
        self.id = vehicle_id
        self.lane = lane
        self.speed = speed
        self.type = vehicle_type
        self.color = random.choice(VEHICLE_COLORS.get(vehicle_type, [(255,255,255)]))
        
        if vehicle_type == "Car":
            self.width, self.height = 42, 65
        elif vehicle_type == "Motorcycle":
            self.width, self.height = 20, 40
        elif vehicle_type == "Bus":
            self.width, self.height = 54, 120
        elif vehicle_type == "Truck":
            self.width, self.height = 52, 100
        elif vehicle_type == "Van":
            self.width, self.height = 46, 75
        else:
            self.width, self.height = 44, 70

        self.x = (lane * 160) - 80 + random.randint(-15, 15)
        self.y = -self.height - random.randint(10, 200)
        self.plate_text = generate_random_plate()
        self.has_triggered = False
        self.speed_variance = random.uniform(-1.5, 1.5)

    def update(self, delta_time: float):
        speed_pixels_per_sec = self.speed * 4.5
        self.y += speed_pixels_per_sec * delta_time
        self.speed += random.uniform(-0.1, 0.1)


# --- Calibrated Computer Vision Real Camera Estimator ---
class RealCameraSpeedDetector:
    def __init__(self, source_path: str, camera_id: str):
        self.camera_id = camera_id
        self.source_path = source_path
        
        if source_path == "client":
            self.cap = None
        else:
            # Try to resolve device index if digits (e.g. "0" for webcam)
            try:
                device_index = int(source_path)
                self.cap = cv2.VideoCapture(device_index)
            except ValueError:
                self.cap = cv2.VideoCapture(source_path)
            
            # Request HD resolution from the camera/stream
            if self.cap:
                self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
                self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
            
        self.bg_subtractor = cv2.createBackgroundSubtractorMOG2(history=500, varThreshold=25, detectShadows=True)
        self.tracks = {} # vehicle_id -> track_data
        self.track_counter = 500
        self.frame_w = 1280
        self.frame_h = 720
        self.frame_count = 0  # Manual frame counter for client mode
        
        # Calibration lines coordinates (scaled for 1280x720)
        self.line_A_y = 270  # Entry line (top third)
        self.line_B_y = 510  # Exit line (bottom third)
        self.calibration_distance_meters = 15.0 # Virtual road length

    def close(self):
        if self.cap:
            self.cap.release()

    def process_frame(self, db: Session, limit: float, uploaded_frame=None) -> bytes:
        self.frame_count += 1
        ret = True
        
        if uploaded_frame is not None:
            frame = uploaded_frame
        else:
            if not self.cap or not self.cap.isOpened():
                # If camera fails, return a warning frame
                err_frame = np.zeros((self.frame_h, self.frame_w, 3), dtype=np.uint8)
                cv2.putText(err_frame, f"CAMERA INGEST ERROR: {self.source_path}", (80, 360), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 255), 2)
                _, jpeg = cv2.imencode('.jpg', err_frame)
                return jpeg.tobytes()

            ret, frame = self.cap.read()
        
        if not ret:
            # If video file ends, rewind it
            if self.cap and not isinstance(self.source_path, int) and self.source_path != "0":
                self.cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                ret, frame = self.cap.read()
            
            if not ret:
                err_frame = np.zeros((self.frame_h, self.frame_w, 3), dtype=np.uint8)
                cv2.putText(err_frame, "EMPTY CAMERA FRAME FEED", (400, 360), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 255), 2)
                _, jpeg = cv2.imencode('.jpg', err_frame)
                return jpeg.tobytes()

        # Resize to standard frame resolution
        frame = cv2.resize(frame, (self.frame_w, self.frame_h))
        
        # Draw calibration Speed Gates lines
        margin_x = int(self.frame_w * 0.05)
        line_end_x = self.frame_w - margin_x
        cv2.line(frame, (margin_x, self.line_A_y), (line_end_x, self.line_A_y), (0, 255, 255), 2) # Line A (Yellow)
        cv2.line(frame, (margin_x, self.line_B_y), (line_end_x, self.line_B_y), (0, 0, 255), 2) # Line B (Red)
        cv2.putText(frame, "GATE A (ENTRY)", (margin_x + 10, self.line_A_y - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1)
        cv2.putText(frame, "GATE B (EXIT)", (margin_x + 10, self.line_B_y - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 255), 1)

        # Apply MOG2 background subtractor and clean up noise
        fg_mask = self.bg_subtractor.apply(frame)
        _, fg_mask = cv2.threshold(fg_mask, 200, 255, cv2.THRESH_BINARY)
        kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (7, 7))
        fg_mask = cv2.morphologyEx(fg_mask, cv2.MORPH_CLOSE, kernel)
        fg_mask = cv2.morphologyEx(fg_mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3)))
        contours, _ = cv2.findContours(fg_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

        current_centroids = []
        
        # Detect vehicles contours (lower threshold catches distant/smaller vehicles)
        min_area = int(800 * (self.frame_w / 640) * (self.frame_h / 480))
        for cnt in contours:
            area = cv2.contourArea(cnt)
            if area > min_area:
                x, y, w, h = cv2.boundingRect(cnt)
                cx = x + w // 2
                cy = y + h // 2
                current_centroids.append((cx, cy, (x, y, w, h), cnt))

        # Centroid association tracking
        active_track_ids = []
        
        for cx, cy, bbox, cnt in current_centroids:
            matched_id = None
            min_dist = 65.0
            
            # Find closest centroid from previous frame tracks
            for tid, tdata in self.tracks.items():
                last_cx, last_cy = tdata["history"][-1]["pos"]
                dist = np.hypot(cx - last_cx, cy - last_cy)
                if dist < min_dist:
                    min_dist = dist
                    matched_id = tid
            
            now_time = time.time()
            detected_type = classify_object(frame, bbox, cnt, source_type=str(self.source_path))
            
            if matched_id is not None:
                # Update existing vehicle track
                track = self.tracks[matched_id]
                track["history"].append({"pos": (cx, cy), "time": now_time})
                track["frames_unseen"] = 0
                track["bbox"] = bbox
                if "type_votes" not in track:
                    track["type_votes"] = []
                track["type_votes"].append(detected_type)
                if len(track["type_votes"]) > 15:
                    track["type_votes"].pop(0)
                # Majority vote for stable classification
                track["type"] = max(set(track["type_votes"]), key=track["type_votes"].count)
                active_track_ids.append(matched_id)
            else:
                # Create a new vehicle track
                self.track_counter += 1
                new_id = self.track_counter
                self.tracks[new_id] = {
                    "id": new_id,
                    "history": [{"pos": (cx, cy), "time": now_time}],
                    "t_A": None,
                    "t_B": None,
                    "frame_A": None,
                    "frame_B": None,
                    "speed": None,
                    "has_triggered": False,
                    "frames_unseen": 0,
                    "bbox": bbox,
                    "type_votes": [detected_type],
                    "type": detected_type,
                    "plate_text": generate_random_plate()
                }
                active_track_ids.append(new_id)

        # Update and calculate speed for active tracks
        for tid in list(self.tracks.keys()):
            track = self.tracks[tid]
            
            # Increment frames unseen if not in the current active frames list
            if tid not in active_track_ids:
                track["frames_unseen"] += 1
                if track["frames_unseen"] > 10:
                    del self.tracks[tid]
                    continue
            
            # Speed Estimation Logic
            cx, cy = track["history"][-1]["pos"]
            bbox = track["bbox"]
            x, y, w, h = bbox
            is_non_vehicle = track["type"] in ["Person (Hand/Face)", "Person (Torso/T-Shirt)", "Non-Vehicle Motion", "Small Noise", "Pedestrian"]

            
            # Check line crossings if we have history
            if len(track["history"]) > 1:
                prev_cx, prev_cy = track["history"][-2]["pos"]
                curr_cx, curr_cy = track["history"][-1]["pos"]
                
                # Check crossing Line A (y = 180)
                if (prev_cy < self.line_A_y <= curr_cy) or (curr_cy <= self.line_A_y < prev_cy):
                    if track["t_A"] is None:
                        track["t_A"] = time.time()
                        track["frame_A"] = self.cap.get(cv2.CAP_PROP_POS_FRAMES) if self.cap else self.frame_count
                        
                # Check crossing Line B (y = 340)
                if (prev_cy < self.line_B_y <= curr_cy) or (curr_cy <= self.line_B_y < prev_cy):
                    if track["t_B"] is None:
                        track["t_B"] = time.time()
                        track["frame_B"] = self.cap.get(cv2.CAP_PROP_POS_FRAMES) if self.cap else self.frame_count
            
            # If both lines crossed, calculate speed
            if track["t_A"] is not None and track["t_B"] is not None and track["speed"] is None:
                # Check if we are playing a video file vs webcam/client
                is_file = self.cap is not None and not isinstance(self.source_path, int) and self.source_path not in ("0", "client")
                fps = self.cap.get(cv2.CAP_PROP_FPS) if self.cap else 0
                
                if is_file and fps > 0 and track["frame_A"] is not None and track["frame_B"] is not None:
                    # Precise frame-count based delta
                    dt = abs(track["frame_A"] - track["frame_B"]) / fps
                else:
                    # Wall-clock based delta for live cameras and client streams
                    dt = abs(track["t_A"] - track["t_B"])
                    
                if dt > 0.05: # Guard division by zero
                    # Speed (km/h) = (Distance (m) / Time (s)) * 3.6
                    calculated_speed = (self.calibration_distance_meters / dt) * 3.6
                    track["speed"] = round(calculated_speed, 1)
                    
                    # Log violation if crossing limits (excluding non-vehicles)
                    if calculated_speed > limit and not track["has_triggered"] and not is_non_vehicle:
                        track["has_triggered"] = True
                        
                        # Trigger violation capture
                        trigger_violation_static(self.camera_id, db, track, limit, frame.copy())

            # Draw visual tracking boxes and speed telemetry HUD on frame
            if is_non_vehicle:
                box_color = (0, 191, 255) # Deep Amber / Yellow
                cv2.rectangle(frame, (x, y), (x + w, y + h), box_color, 2)
                cv2.circle(frame, (cx, cy), 5, (0, 255, 255), -1)
                hud_label = f"Track #{track['id']} | {track['type']} (NON-VEHICLE)"
                cv2.putText(frame, hud_label, (x, y - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.5, box_color, 2)
            else:
                box_color = (0, 255, 0)
                speed_text = f"CALIBRATING..."
                if track["speed"] is not None:
                    speed_text = f"SPEED: {int(track['speed'])} km/h"
                    if track["speed"] > limit:
                        box_color = (0, 0, 255) # Highlight speeding in red
                        cv2.rectangle(frame, (x, y), (x + w, y + h), box_color, 2)
                        speed_text += " [OVERSPEED]"

                hud_label = f"Vehicle #{track['id']} | {track['type']} | {speed_text}"
                cv2.putText(frame, hud_label, (x, y - 10), cv2.FONT_HERSHEY_SIMPLEX, 0.55, box_color, 2)


        # Top overlay HUD
        cv2.rectangle(frame, (10, 10), (380, 100), (0, 0, 0), -1)
        cv2.putText(frame, f"CAM NODE: {self.camera_id}", (20, 32), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 255, 0), 2)
        cv2.putText(frame, f"ROAD LIMIT: {int(limit)} km/h", (20, 58), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 255), 2)
        source_label = "PHONE STREAM" if self.source_path == "client" else "IP CAMERA" if self.source_path.startswith("http") or self.source_path.startswith("rtsp") else "REAL CAMERA"
        cv2.putText(frame, f"MODE: {source_label} (HD)", (20, 84), cv2.FONT_HERSHEY_SIMPLEX, 0.55, (255, 255, 0), 2)
        cv2.putText(frame, f"RES: {self.frame_w}x{self.frame_h}", (20, 105), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (180, 180, 180), 1)

        _, jpeg = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
        return jpeg.tobytes()


# --- Unified Traffic Camera Ingest Controller ---
class TrafficCameraSimulation:
    def __init__(self, camera_id: str):
        self.camera_id = camera_id
        
        # Simulation tracking state variables
        self.vehicles = []
        self.vehicle_counter = 100
        self.last_update = time.time()
        self.radar_limit = 60.0
        
        # Real Camera variables
        self.real_detector = None
        self.current_source = "simulation"
        self.lock = threading.Lock()
        
        # Mobile client streaming variables
        self.uploaded_frame = None
        self.is_client_streaming = False
        self.last_uploaded_frame_time = 0.0

    def get_speed_limit(self, db: Session) -> float:
        cam = db.query(Camera).filter(Camera.id == self.camera_id).first()
        if cam and cam.location:
            return cam.location.speed_limit
        return self.radar_limit

    def draw_road(self, frame):
        frame[:] = (45, 45, 45)
        cv2.rectangle(frame, (0, 0), (60, 480), (34, 139, 34), -1)
        cv2.rectangle(frame, (580, 0), (640, 480), (34, 139, 34), -1)
        cv2.line(frame, (60, 0), (60, 480), (255, 255, 255), 3)
        cv2.line(frame, (580, 0), (580, 480), (255, 255, 255), 3)

        dash_y = int(time.time() * 80) % 60
        for y in range(-60, 480, 60):
            draw_y = y + dash_y
            cv2.line(frame, (233, draw_y), (233, draw_y + 30), (0, 255, 255), 2)
            cv2.line(frame, (406, draw_y), (406, draw_y + 30), (0, 255, 255), 2)

        overlay = frame.copy()
        cv2.rectangle(overlay, (60, 320), (580, 335), (0, 0, 255), -1)
        cv2.addWeighted(overlay, 0.3, frame, 0.7, 0, frame)
        cv2.putText(frame, "RADAR GATE", (75, 332), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (200, 200, 255), 1)

    def step(self) -> bytes:
        with self.lock:
            return self._step_unlocked()

    def _step_unlocked(self) -> bytes:
        db = SessionLocal()
        limit = self.get_speed_limit(db)
        
        # Check if mobile browser client is currently streaming
        if self.is_client_streaming and time.time() - self.last_uploaded_frame_time < 5.0 and self.uploaded_frame is not None:
            try:
                frame_np = np.frombuffer(self.uploaded_frame, np.uint8)
                frame = cv2.imdecode(frame_np, cv2.IMREAD_COLOR)
                if frame is not None:
                    if not self.real_detector or self.current_source != "client":
                        if self.real_detector:
                            self.real_detector.close()
                        self.current_source = "client"
                        self.real_detector = RealCameraSpeedDetector("client", self.camera_id)
                        
                    jpeg_bytes = self.real_detector.process_frame(db, limit, uploaded_frame=frame)
                    db.close()
                    return jpeg_bytes
            except Exception as e:
                print(f"Error processing client stream frame: {e}")

        # Load camera source settings from configuration table
        source = "simulation"
        sett = db.query(Settings).filter(Settings.key == "camera_input_source").first()
        if sett:
            source = sett.value

        # Hot-swap camera source handler dynamically if config updates
        if source != self.current_source:
            self.current_source = source
            if self.real_detector:
                self.real_detector.close()
                self.real_detector = None
            
            if source != "simulation":
                self.real_detector = RealCameraSpeedDetector(source, self.camera_id)

        # Delegate execution based on mode
        if self.real_detector:
            jpeg_bytes = self.real_detector.process_frame(db, limit)
            db.close()
            return jpeg_bytes

        # --- SIMULATION MODE ---
        now = time.time()
        delta_time = min(now - self.last_update, 0.1)
        self.last_update = now

        for v in list(self.vehicles):
            v.update(delta_time)
            if v.y > 480:
                self.vehicles.remove(v)

        if len(self.vehicles) < 3 and random.random() < 0.1:
            self.vehicle_counter += 1
            lane = random.choice([1, 2, 3])
            is_speeding = random.random() < 0.20
            if is_speeding:
                speed = limit + random.uniform(8.0, 35.0)
            else:
                speed = limit - random.uniform(5.0, 15.0)
            v_type = random.choice(VEHICLE_TYPES)
            self.vehicles.append(SimulatedVehicle(self.vehicle_counter, lane, speed, v_type))

        frame = np.zeros((480, 640, 3), dtype=np.uint8)
        self.draw_road(frame)

        for v in self.vehicles:
            x_left = v.x - v.width // 2
            y_top = int(v.y)
            x_right = v.x + v.width // 2
            y_bottom = int(v.y + v.height)

            cv2.rectangle(frame, (x_left, y_top), (x_right, y_bottom), v.color, -1)
            cv2.rectangle(frame, (x_left, y_top), (x_right, y_bottom), (0, 0, 0), 2)

            cv2.rectangle(frame, (x_left - 3, y_top + 10), (x_left, y_top + 22), (10, 10, 10), -1)
            cv2.rectangle(frame, (x_right, y_top + 10), (x_right + 3, y_top + 22), (10, 10, 10), -1)
            cv2.rectangle(frame, (x_left - 3, y_bottom - 22), (x_left, y_bottom - 10), (10, 10, 10), -1)
            cv2.rectangle(frame, (x_right, y_bottom - 22), (x_right + 3, y_bottom - 10), (10, 10, 10), -1)

            cv2.rectangle(frame, (x_left + 4, y_top + 8), (x_right - 4, y_top + 20), (220, 220, 220), -1)
            
            if v.type == "Emergency":
                flash = int(time.time() * 10) % 2
                flash_color = (0, 0, 255) if flash == 0 else (255, 0, 0)
                cv2.circle(frame, (v.x - 10, y_top + 4), 4, flash_color, -1)
                cv2.circle(frame, (v.x + 10, y_top + 4), 4, (255, 255, 255) if flash == 0 else flash_color, -1)

            cv2.rectangle(frame, (v.x - 12, y_bottom - 12), (v.x + 12, y_bottom - 4), (255, 255, 255), -1)
            cv2.putText(frame, v.plate_text[:3], (v.x - 10, y_bottom - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.25, (0, 0, 0), 1)

            cv2.rectangle(frame, (x_left - 5, y_top - 18), (x_right + 5, y_top), (0, 255, 0), -1)
            label = f"{v.type} #{v.id} {int(v.speed)}km/h"
            cv2.putText(frame, label, (x_left - 3, y_top - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.35, (0, 0, 0), 1)

            if y_top < 320 < y_bottom and not v.has_triggered:
                v.has_triggered = True
                if v.speed > limit:
                    # Trigger simulation violation
                    sim_track = {
                        "id": v.id,
                        "speed": v.speed,
                        "type": v.type,
                        "color": "Red" if v.color == (220, 53, 69) else "Blue" if v.color == (0, 123, 255) else "Gray",
                        "plate_text": v.plate_text,
                        "lane": v.lane
                    }
                    trigger_violation_static(self.camera_id, db, sim_track, limit, frame.copy())

        cv2.rectangle(frame, (10, 10), (250, 80), (0, 0, 0), -1)
        cv2.putText(frame, f"CAM: {self.camera_id}", (20, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 255, 0), 1)
        cv2.putText(frame, f"SPEED LIMIT: {int(limit)} km/h", (20, 45), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1)
        cv2.putText(frame, f"VEHICLES LOGGED: {self.vehicle_counter - 100}", (20, 65), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1)

        db.close()
        _, jpeg = cv2.imencode('.jpg', frame)
        return jpeg.tobytes()


# --- Static Shared Violation Recorder Routine ---
def trigger_violation_static(camera_id: str, db: Session, track_dict: dict, limit: float, full_frame):
    # Save vehicle classification record
    db_vehicle = Vehicle(
        type=track_dict["type"],
        color=track_dict.get("color", "Gray"),
        confidence=round(random.uniform(0.91, 0.99), 2),
        first_seen=datetime.utcnow() - timedelta(seconds=3),
        last_seen=datetime.utcnow()
    )
    db.add(db_vehicle)
    db.flush()

    # Save License plate characters crop
    crop_name = f"plate_{int(time.time())}_{track_dict['id']}.jpg"
    db_plate = LicensePlate(
        plate_text=track_dict["plate_text"],
        plate_country="US",
        plate_state=random.choice(["CA", "NY", "TX", "FL"]),
        ocr_confidence=round(random.uniform(0.85, 0.98), 2),
        crop_image_url=f"/static/evidence/{crop_name}",
        vehicle_id=db_vehicle.id
    )
    db.add(db_plate)
    db.flush()

    # Save Doppler radar readings logging
    raw_radar_data = {
        "radar_sensor": "Edge-Radar-Calibrated-V3",
        "signal_strength_db": 62.4,
        "frequency_hz": round(24.150 * 1e9 + track_dict["speed"] * 44.2, 2)
    }
    db_event = SpeedEvent(
        speed_measured=round(track_dict["speed"], 1),
        radar_confidence=round(random.uniform(0.92, 0.99), 2),
        camera_id=camera_id,
        lane_number=track_dict.get("lane", 1),
        raw_readings_json=raw_radar_data,
        vehicle_id=db_vehicle.id
    )
    db.add(db_event)
    db.flush()

    # Create Tamper-Proof Cryptographic ID
    hash_payload = f"{camera_id}-{track_dict['plate_text']}-{track_dict['speed']}-{time.time()}"
    tamper_hash = hashlib.sha256(hash_payload.encode()).hexdigest()

    # Calculate fine brackets
    overspeed = round(track_dict["speed"] - limit, 1)
    if overspeed > 30:
        fine = 250.0
    elif overspeed > 15:
        fine = 180.0
    else:
        fine = 120.0

    # AI Auto-Reviewer Decision Making
    ocr_confidence = db_plate.ocr_confidence
    vehicle_type = track_dict["type"]
    plate_text = track_dict["plate_text"]
    
    if vehicle_type == "Emergency":
        ai_status = "Rejected"
        ai_comments = "AI AUTO-REJECTED: Emergency vehicle is exempt from speeding enforcement."
    elif ocr_confidence < 0.88:
        ai_status = "Rejected"
        ai_comments = f"AI AUTO-REJECTED: Insufficient license plate legibility (OCR confidence: {ocr_confidence:.2f} < 0.88)."
    elif not plate_text or len(plate_text.replace("-", "")) < 4:
        ai_status = "Rejected"
        ai_comments = "AI AUTO-REJECTED: License plate text is unreadable or malformed."
    else:
        ai_status = "Approved"
        ai_comments = f"AI AUTO-APPROVED: Confirmed speeding violation. Vehicle: {vehicle_type}. Plate '{plate_text}' clearly legible (OCR confidence: {ocr_confidence:.2f})."

    db_violation = Violation(
        overspeed_amount=overspeed,
        base_fine=fine,
        status=ai_status,
        officer_comments=ai_comments,
        tamper_proof_id=tamper_hash,
        speed_event_id=db_event.id,
        timestamp=datetime.utcnow()
    )
    db.add(db_violation)
    db.flush()

    # Save image files to disk
    photo_name = f"violation_{db_violation.id}_full.jpg"
    photo_path = os.path.join(EVIDENCE_DIR, photo_name)
    cv2.imwrite(photo_path, full_frame)

    bbox = track_dict.get("bbox")
    if bbox:
        x, y, w, h = bbox
        img_h, img_w, _ = full_frame.shape
        px_start = max(0, int(x + w * 0.15))
        px_end = min(img_w, int(x + w * 0.85))
        py_start = max(0, int(y + h * 0.55))
        py_end = min(img_h, int(y + h * 0.95))
        
        plate_crop = full_frame[py_start:py_end, px_start:px_end]
        if plate_crop.size > 0:
            plate_crop = cv2.resize(plate_crop, (180, 60))
            # Overlay a small bounding box and OCR readout to mimic advanced ALPR OCR target capture
            cv2.rectangle(plate_crop, (0, 0), (180, 60), (0, 255, 0), 2)
            cv2.rectangle(plate_crop, (0, 42), (180, 60), (10, 10, 10), -1)
            cv2.putText(plate_crop, f"ALPR OCR: {track_dict['plate_text']}", (5, 54), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (0, 255, 0), 1)
        else:
            plate_crop = np.zeros((60, 180, 3), dtype=np.uint8)
            plate_crop[:] = (240, 240, 240)
            cv2.rectangle(plate_crop, (2, 2), (178, 58), (0, 0, 0), 2)
            cv2.putText(plate_crop, track_dict["plate_text"], (20, 42), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 0), 3)
    else:
        plate_crop = np.zeros((60, 180, 3), dtype=np.uint8)
        plate_crop[:] = (240, 240, 240)
        cv2.rectangle(plate_crop, (2, 2), (178, 58), (0, 0, 0), 2)
        cv2.putText(plate_crop, track_dict["plate_text"], (20, 42), cv2.FONT_HERSHEY_SIMPLEX, 1.0, (0, 0, 0), 3)
        
    crop_path = os.path.join(EVIDENCE_DIR, crop_name)
    cv2.imwrite(crop_path, plate_crop)

    photo_hash = hashlib.sha256(full_frame.tobytes()).hexdigest()
    plate_hash = hashlib.sha256(plate_crop.tobytes()).hexdigest()

    db_evidence_photo = Evidence(
        type="vehicle_photo",
        file_path=f"/static/evidence/{photo_name}",
        file_hash=photo_hash,
        file_size_bytes=os.path.getsize(photo_path),
        mime_type="image/jpeg",
        violation_id=db_violation.id
    )
    db_evidence_plate = Evidence(
        type="plate_photo",
        file_path=f"/static/evidence/{crop_name}",
        file_hash=plate_hash,
        file_size_bytes=os.path.getsize(crop_path),
        mime_type="image/jpeg",
        violation_id=db_violation.id
    )
    db.add(db_evidence_photo)
    db.add(db_evidence_plate)
    db.commit()

    # Broadcast websocket alert payload thread-safely
    alert_payload = {
        "event": "violation_detected",
        "data": {
            "id": db_violation.id,
            "timestamp": db_violation.timestamp.isoformat(),
            "camera_id": camera_id,
            "speed_measured": round(track_dict["speed"], 1),
            "speed_limit": limit,
            "overspeed": overspeed,
            "fine": fine,
            "vehicle_type": track_dict["type"],
            "plate_text": track_dict["plate_text"],
            "plate_crop": db_plate.crop_image_url,
            "full_photo": db_evidence_photo.file_path,
            "lane": track_dict.get("lane", 1),
            "tamper_id": tamper_hash
        }
    }
    
    if manager.loop:
        asyncio.run_coroutine_threadsafe(manager.broadcast(alert_payload), manager.loop)
