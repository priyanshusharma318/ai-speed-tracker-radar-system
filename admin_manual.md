# Administrator Control Manual: Speed Radar System

This guide outlines advanced configuration, security auditing, and hardware registration inside the admin terminal.

---

## 🔐 Administrator Access

Log in as `admin` with password `admin123` to open configuration panels.

---

## 📹 Camera Node Management

Administrators can add, update, and configure traffic cameras.

### Registering a New Camera Node:
1. Navigate to the **Camera Stations** tab.
2. Click **Register Camera** in the top-right.
3. Fill in camera specifications:
   - **ID**: Custom node key (e.g. `CAM-004`).
   - **Serial Number**: Manufacturer serial.
   - **IP Address & Port**: Device stream endpoint properties.
   - **Target Location**: Assign the camera to a road segment.
4. Click **Register Camera Station**. The node will join the grid with online/offline monitoring metrics.

---

## 🗺️ Roadway Installation & Speed Limits

Define and adjust locations and speed limits:
1. Click **Add Location** in the top-right of the **Camera Stations** tab.
2. Configure roadway properties:
   - **Location Name**: Area description.
   - **Roadway Name**: Highway/street identifier.
   - **Latitude/Longitude**: Placement coordinates.
   - **Speed Limit**: Speed threshold (in km/h).
3. Save. Assigned camera nodes will automatically update their radar thresholds.

---

## 🛡️ Security Auditing (Audit Logs)

The system maintains detailed logs of all database and server events for chain-of-custody tracking.

To review system activity:
1. Navigate to the **System Audit Logs** tab.
2. Inspect the immutable log table containing:
   - **User**: Officer/Administrator who performed the action.
   - **Action**: Event category (e.g., `LOGIN`, `REVIEW_VIOLATION`, `UPDATE_SETTING`).
   - **Target**: Database model affected.
   - **Date & Time**: Event timestamp.
   - **Transaction Details**: Description of changes.
