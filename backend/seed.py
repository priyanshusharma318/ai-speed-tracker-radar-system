from app.core.database import SessionLocal, Base, engine
from app.models import models
from app.core import security

def seed_database():
    print("Resetting database...")
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    
    db = SessionLocal()
    
    # 1. Seed Roles
    print("Seeding roles...")
    admin_role = models.Role(name="Administrator", description="Full system access, camera registration, user configuration, settings.")
    sup_role = models.Role(name="Supervisor", description="Approve/reject violations, review audit logs, generate reports.")
    off_role = models.Role(name="Officer", description="Monitor active radar, view dashboard alerts, add officer comments on violations.")
    
    db.add_all([admin_role, sup_role, off_role])
    db.commit()
    
    # 2. Seed Users
    print("Seeding users...")
    admin_user = models.User(
        username="admin",
        email="admin@policedept.gov",
        hashed_password=security.get_password_hash("admin123"),
        full_name="Chief Admin Officer",
        role_id=admin_role.id
    )
    sup_user = models.User(
        username="supervisor",
        email="supervisor@policedept.gov",
        hashed_password=security.get_password_hash("supervisor123"),
        full_name="Sergeant Supervisor",
        role_id=sup_role.id
    )
    off_user = models.User(
        username="officer",
        email="officer@policedept.gov",
        hashed_password=security.get_password_hash("officer123"),
        full_name="Officer Patrolman",
        role_id=off_role.id
    )
    
    db.add_all([admin_user, sup_user, off_user])
    db.commit()

    # 3. Seed Locations
    print("Seeding locations...")
    loc1 = models.Location(name="Interstate 90 - MP 14", road_name="I-90 Eastbound", latitude=42.3601, longitude=-71.0589, speed_limit=100.0)
    loc2 = models.Location(name="Broadway & 42nd St Corridor", road_name="Broadway Ave", latitude=40.7580, longitude=-73.9855, speed_limit=50.0)
    loc3 = models.Location(name="Lincoln Tunnel Entrance", road_name="Route 495", latitude=40.7628, longitude=-74.0084, speed_limit=60.0)
    
    db.add_all([loc1, loc2, loc3])
    db.commit()

    # 4. Seed Cameras
    print("Seeding cameras...")
    cam1 = models.Camera(
        id="CAM-001",
        serial_number="CAM-SN-9018481",
        model="Edge-Vision-Radar-X",
        ip_address="192.168.10.21",
        port=554,
        status="online",
        recording_status="active",
        firmware_version="v2.14-b89",
        storage_total_gb=1000.0,
        storage_used_gb=84.2,
        location_id=loc1.id
    )
    cam2 = models.Camera(
        id="CAM-002",
        serial_number="CAM-SN-9018482",
        model="Edge-Vision-Radar-X",
        ip_address="192.168.10.22",
        port=554,
        status="online",
        recording_status="active",
        firmware_version="v2.14-b89",
        storage_total_gb=1000.0,
        storage_used_gb=154.8,
        location_id=loc2.id
    )
    cam3 = models.Camera(
        id="CAM-003",
        serial_number="CAM-SN-9018483",
        model="Heli-Radar-Dome",
        ip_address="192.168.10.23",
        port=8080,
        status="offline",
        recording_status="inactive",
        firmware_version="v1.89-b12",
        storage_total_gb=500.0,
        storage_used_gb=12.1,
        location_id=loc3.id
    )
    
    db.add_all([cam1, cam2, cam3])
    db.commit()

    # 5. Seed System Settings
    print("Seeding configuration settings...")
    s1 = models.Settings(key="overspeed_tolerance_kmh", value="5.0", description="Buffer margin added to speed limit before triggering violations.")
    s2 = models.Settings(key="auto_approve_violations", value="false", description="Flag to automatically approve violations below 10% overspeed.")
    s3 = models.Settings(key="email_notifications_enabled", value="false", description="Master switch for automated email alerts to violators.")
    s4 = models.Settings(key="camera_input_source", value="0", description="Source for camera feeds: 'simulation', '0' for webcam, or path to MP4 file.")
    
    db.add_all([s1, s2, s3, s4])
    db.commit()
    
    print("Database seeding completed successfully.")
    db.close()

if __name__ == "__main__":
    seed_database()
