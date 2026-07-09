import os
import sys
import pytest
from fastapi.testclient import TestClient

# Add app to path
sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.main import app
from app.core.database import Base, engine, SessionLocal
from app.models import models
from app.core import security

client = TestClient(app)

@pytest.fixture(scope="module", autouse=True)
def setup_test_db():
    # Setup fresh database tables
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    
    db = SessionLocal()
    # Seed roles
    admin_role = models.Role(name="Administrator", description="Admin access")
    officer_role = models.Role(name="Officer", description="Officer access")
    db.add_all([admin_role, officer_role])
    db.commit()
    
    # Seed admin user
    admin_user = models.User(
        username="test_admin",
        email="test_admin@policedept.gov",
        hashed_password=security.get_password_hash("password123"),
        full_name="Test Administrator",
        role_id=admin_role.id
    )
    db.add(admin_user)
    db.commit()
    db.close()
    
    yield
    
    # Cleanup database
    Base.metadata.drop_all(bind=engine)

def test_user_authentication():
    # Attempt login with correct credentials
    response = client.post(
        "/api/auth/login",
        json={"username": "test_admin", "email": "test_admin@policedept.gov", "password": "password123", "full_name": "", "role_id": 1}
    )
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["role"] == "Administrator"

def test_authentication_failure():
    # Attempt login with invalid credentials
    response = client.post(
        "/api/auth/login",
        json={"username": "test_admin", "email": "test_admin@policedept.gov", "password": "wrong_password", "full_name": "", "role_id": 1}
    )
    assert response.status_code == 401

def test_get_profile():
    # Authenticate first
    login_res = client.post(
        "/api/auth/login",
        json={"username": "test_admin", "email": "test_admin@policedept.gov", "password": "password123", "full_name": "", "role_id": 1}
    )
    token = login_res.json()["access_token"]
    
    # Get profile
    response = client.get(
        "/api/users/me",
        headers={"Authorization": f"Bearer {token}"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["username"] == "test_admin"
    assert data["role"]["name"] == "Administrator"

def test_add_location_and_camera():
    login_res = client.post(
        "/api/auth/login",
        json={"username": "test_admin", "email": "test_admin@policedept.gov", "password": "password123", "full_name": "", "role_id": 1}
    )
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Add Location
    loc_res = client.post(
        "/api/locations",
        json={
            "name": "Test Location Segment",
            "road_name": "Test Highway",
            "latitude": 40.7128,
            "longitude": -74.0060,
            "speed_limit": 80.0
        },
        headers=headers
    )
    assert loc_res.status_code == 200
    loc_id = loc_res.json()["id"]

    # 2. Add Camera Station
    cam_res = client.post(
        "/api/cameras",
        json={
            "id": "CAM-TEST-01",
            "serial_number": "SN-TEST-8901",
            "model": "Edge-Radar-Cam-V2",
            "ip_address": "192.168.10.100",
            "port": 554,
            "location_id": loc_id
        },
        headers=headers
    )
    assert cam_res.status_code == 200
    assert cam_res.json()["id"] == "CAM-TEST-01"

def test_list_cameras():
    response = client.get("/api/cameras")
    assert response.status_code == 200
    cameras = response.json()
    assert len(cameras) >= 1
    assert cameras[0]["id"] == "CAM-TEST-01"
