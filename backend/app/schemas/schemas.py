from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List, Dict, Any
from datetime import datetime

# Token Schemas
class Token(BaseModel):
    access_token: str
    token_type: str
    role: str
    full_name: str

class TokenData(BaseModel):
    username: Optional[str] = None

# Role Schemas
class RoleResponse(BaseModel):
    id: int
    name: str
    description: Optional[str] = None

    class Config:
        from_attributes = True

# User Schemas
class UserCreate(BaseModel):
    username: str
    email: EmailStr
    password: str
    full_name: str
    role_id: int

class UserResponse(BaseModel):
    id: int
    username: str
    email: str
    full_name: str
    is_active: bool
    role: RoleResponse
    created_at: datetime

    class Config:
        from_attributes = True

# Location Schemas
class LocationCreate(BaseModel):
    name: str
    road_name: str
    latitude: float
    longitude: float
    speed_limit: float

class LocationResponse(BaseModel):
    id: int
    name: str
    road_name: str
    latitude: float
    longitude: float
    speed_limit: float

    class Config:
        from_attributes = True

# Camera Schemas
class CameraCreate(BaseModel):
    id: str
    serial_number: str
    model: Optional[str] = None
    ip_address: Optional[str] = None
    port: Optional[int] = None
    location_id: Optional[int] = None

class CameraUpdate(BaseModel):
    status: Optional[str] = None
    recording_status: Optional[str] = None
    storage_used_gb: Optional[float] = None
    location_id: Optional[int] = None

class CameraResponse(BaseModel):
    id: str
    serial_number: str
    model: Optional[str] = None
    ip_address: Optional[str] = None
    port: Optional[int] = None
    status: str
    recording_status: str
    firmware_version: Optional[str] = None
    storage_total_gb: float
    storage_used_gb: float
    location: Optional[LocationResponse] = None
    created_at: datetime

    class Config:
        from_attributes = True

# Vehicle & Plate Schemas
class VehicleResponse(BaseModel):
    id: int
    type: str
    color: Optional[str] = None
    confidence: float
    first_seen: datetime
    last_seen: datetime

    class Config:
        from_attributes = True

class LicensePlateResponse(BaseModel):
    id: int
    plate_text: str
    plate_country: str
    plate_state: Optional[str] = None
    ocr_confidence: float
    crop_image_url: Optional[str] = None
    created_at: datetime

    class Config:
        from_attributes = True

# Speed Event Schemas
class SpeedEventCreate(BaseModel):
    speed_measured: float
    radar_confidence: float
    lidar_confidence: Optional[float] = None
    camera_id: str
    lane_number: int
    raw_readings_json: Optional[Dict[str, Any]] = None
    vehicle_type: str
    vehicle_color: Optional[str] = None
    vehicle_confidence: float
    plate_text: Optional[str] = None
    plate_ocr_confidence: Optional[float] = None

class SpeedEventResponse(BaseModel):
    id: int
    speed_measured: float
    radar_confidence: float
    lidar_confidence: Optional[float] = None
    timestamp: datetime
    lane_number: int
    raw_readings_json: Optional[Dict[str, Any]] = None
    camera_id: str
    vehicle: Optional[VehicleResponse] = None

    class Config:
        from_attributes = True

# Evidence Schemas
class EvidenceResponse(BaseModel):
    id: int
    type: str
    file_path: str
    file_hash: str
    file_size_bytes: int
    mime_type: str
    created_at: datetime

    class Config:
        from_attributes = True

# Violation Schemas
class ViolationUpdate(BaseModel):
    status: str # Approved, Rejected
    officer_comments: Optional[str] = None

class ViolationResponse(BaseModel):
    id: int
    timestamp: datetime
    overspeed_amount: float
    base_fine: float
    status: str
    officer_comments: Optional[str] = None
    tamper_proof_id: str
    review_timestamp: Optional[datetime] = None
    speed_event: SpeedEventResponse
    reviewer: Optional[UserResponse] = None
    evidence: List[EvidenceResponse] = []

    class Config:
        from_attributes = True

# Audit Log Schema
class AuditLogResponse(BaseModel):
    id: int
    action: str
    target_type: Optional[str] = None
    target_id: Optional[str] = None
    timestamp: datetime
    ip_address: Optional[str] = None
    details: Optional[str] = None
    user: Optional[UserResponse] = None

    class Config:
        from_attributes = True

# Report Schemas
class ReportCreate(BaseModel):
    title: str
    type: str # Daily, Weekly, Monthly, Custom
    parameters_json: Optional[Dict[str, Any]] = None

class ReportResponse(BaseModel):
    id: int
    title: str
    type: str
    file_path: str
    status: str
    parameters_json: Optional[Dict[str, Any]] = None
    created_at: datetime

    class Config:
        from_attributes = True

# Settings Schemas
class SettingsResponse(BaseModel):
    id: int
    key: str
    value: str
    description: Optional[str] = None
    updated_at: datetime

    class Config:
        from_attributes = True

class SettingsUpdate(BaseModel):
    value: str

# Manual Edge Ingest Schema
class ManualViolationCreate(BaseModel):
    speed_measured: float
    camera_id: str
    lane_number: int
    vehicle_type: str
    plate_text: str
    full_photo_base64: str
    plate_photo_base64: str
