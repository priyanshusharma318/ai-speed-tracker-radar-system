from sqlalchemy import Column, Integer, String, Float, Boolean, DateTime, ForeignKey, Text, JSON
from sqlalchemy.orm import relationship
import datetime
from app.core.database import Base

class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), unique=True, nullable=False, index=True) # Administrator, Supervisor, Officer
    description = Column(String(255), nullable=True)

    users = relationship("User", back_populates="role")

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(50), unique=True, nullable=False, index=True)
    email = Column(String(100), unique=True, nullable=False, index=True)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(100), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    role_id = Column(Integer, ForeignKey("roles.id"), nullable=False)

    role = relationship("Role", back_populates="users")
    audit_logs = relationship("AuditLog", back_populates="user")
    reports = relationship("Report", back_populates="generated_by")
    violations = relationship("Violation", back_populates="reviewer")

class Location(Base):
    __tablename__ = "locations"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False, index=True)
    road_name = Column(String(100), nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    speed_limit = Column(Float, nullable=False) # Configurable speed limit for the location in km/h
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    cameras = relationship("Camera", back_populates="location")

class Camera(Base):
    __tablename__ = "cameras"

    id = Column(String(50), primary_key=True, index=True) # e.g. CAM-001
    serial_number = Column(String(100), unique=True, nullable=False)
    model = Column(String(100), nullable=True)
    ip_address = Column(String(50), nullable=True)
    port = Column(Integer, nullable=True)
    status = Column(String(20), default="online") # online, offline
    recording_status = Column(String(20), default="active") # active, inactive
    firmware_version = Column(String(30), nullable=True)
    storage_total_gb = Column(Float, default=500.0)
    storage_used_gb = Column(Float, default=12.5)
    location_id = Column(Integer, ForeignKey("locations.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    location = relationship("Location", back_populates="cameras")
    speed_events = relationship("SpeedEvent", back_populates="camera")

class Vehicle(Base):
    __tablename__ = "vehicles"

    id = Column(Integer, primary_key=True, index=True)
    type = Column(String(30), nullable=False) # Car, Motorcycle, Bus, Truck, Van, Emergency
    color = Column(String(30), nullable=True)
    confidence = Column(Float, default=1.0) # AI detection confidence
    first_seen = Column(DateTime, default=datetime.datetime.utcnow)
    last_seen = Column(DateTime, default=datetime.datetime.utcnow)

    license_plates = relationship("LicensePlate", back_populates="vehicle")
    speed_events = relationship("SpeedEvent", back_populates="vehicle")

class LicensePlate(Base):
    __tablename__ = "license_plates"

    id = Column(Integer, primary_key=True, index=True)
    plate_text = Column(String(20), nullable=False, index=True)
    plate_country = Column(String(50), default="US")
    plate_state = Column(String(50), nullable=True)
    ocr_confidence = Column(Float, default=1.0)
    crop_image_url = Column(String(255), nullable=True)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    vehicle = relationship("Vehicle", back_populates="license_plates")

class SpeedEvent(Base):
    __tablename__ = "speed_events"

    id = Column(Integer, primary_key=True, index=True)
    speed_measured = Column(Float, nullable=False)
    radar_confidence = Column(Float, default=1.0)
    lidar_confidence = Column(Float, nullable=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    lane_number = Column(Integer, default=1)
    raw_readings_json = Column(JSON, nullable=True) # stores raw Doppler / LiDAR readings log

    camera_id = Column(String(50), ForeignKey("cameras.id"), nullable=False)
    vehicle_id = Column(Integer, ForeignKey("vehicles.id"), nullable=True)

    camera = relationship("Camera", back_populates="speed_events")
    vehicle = relationship("Vehicle", back_populates="speed_events")
    violations = relationship("Violation", back_populates="speed_event")

class Violation(Base):
    __tablename__ = "violations"

    id = Column(Integer, primary_key=True, index=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    overspeed_amount = Column(Float, nullable=False)
    base_fine = Column(Float, default=150.0)
    status = Column(String(20), default="Pending") # Pending, Approved, Rejected
    officer_comments = Column(Text, nullable=True)
    tamper_proof_id = Column(String(100), unique=True, nullable=False, index=True) # SHA-256 integrity hash
    review_timestamp = Column(DateTime, nullable=True)

    speed_event_id = Column(Integer, ForeignKey("speed_events.id"), nullable=False)
    reviewer_id = Column(Integer, ForeignKey("users.id"), nullable=True)

    speed_event = relationship("SpeedEvent", back_populates="violations")
    reviewer = relationship("User", back_populates="violations")
    evidence = relationship("Evidence", back_populates="violation")

class Evidence(Base):
    __tablename__ = "evidence"

    id = Column(Integer, primary_key=True, index=True)
    type = Column(String(30), nullable=False) # vehicle_photo, vehicle_video, plate_photo
    file_path = Column(String(255), nullable=False)
    file_hash = Column(String(64), nullable=False) # SHA-256 hash of file for tamper-proof verification
    file_size_bytes = Column(Integer, nullable=False)
    mime_type = Column(String(50), default="image/jpeg")
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    violation_id = Column(Integer, ForeignKey("violations.id"), nullable=False)

    violation = relationship("Violation", back_populates="evidence")

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    action = Column(String(100), nullable=False) # e.g. LOGIN, UPDATE_VIOLATION, EXPORT_REPORT
    target_type = Column(String(50), nullable=True) # e.g. violation, camera, settings
    target_id = Column(String(100), nullable=True)
    timestamp = Column(DateTime, default=datetime.datetime.utcnow, index=True)
    ip_address = Column(String(50), nullable=True)
    details = Column(Text, nullable=True)

    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    user = relationship("User", back_populates="audit_logs")

class Report(Base):
    __tablename__ = "reports"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(150), nullable=False)
    type = Column(String(30), nullable=False) # Daily, Weekly, Monthly, Custom
    file_path = Column(String(255), nullable=False)
    status = Column(String(20), default="Done") # Done, Failed
    parameters_json = Column(JSON, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    generated_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    generated_by = relationship("User", back_populates="reports")

class Settings(Base):
    __tablename__ = "settings"

    id = Column(Integer, primary_key=True, index=True)
    key = Column(String(50), unique=True, nullable=False, index=True)
    value = Column(String(255), nullable=False)
    description = Column(String(255), nullable=True)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)
