# Officer Operation Manual: Speed Radar System

This guide outlines operations inside the Speed Radar Enforcement Terminal.

---

## 🔐 System Logins

Log in using the details matching your assigned dispatch role:
- **Officer**: Log in as `officer` / `officer123` to monitor speeds, review alarms, and write case files.
- **Supervisor**: Log in as `supervisor` / `supervisor123` to dismiss tickets, authorize fines, and run reports.

---

## 📺 Operations Room (Dashboard)

The Operations Room is the main patrol interface.

### 1. Live Video Streams
- Select active cameras (e.g. `CAM-001`) from the top-right selection box.
- The stream overlays real-time AI bounding boxes mapping vehicles (Cars, Trucks, Motorcycles) and listing measured speeds.

### 2. Live Speed Telemetry Gate
- Displays a chronological list of speeding events crossing the radar line.
- Color indexes denote severity:
  - **Red**: Severe speed violations (Speed > Limit).

### 3. Alarm Alerts
- When a severe speed violation occurs, a red alert banner pops up at the top of the interface.
- Click **Intercept / Review** to immediately review the violation details.

---

## 📂 Violation Logs (Evidence Vault)

Search, review, and confirm speeding violations here.

### 1. Searching Records
- Filter citations by **License Plate**, **Review Status** (Pending, Approved, Rejected), **Vehicle Type**, or **Camera Node**.
- Use partial plate strings (e.g. "ABC") to find matching plate scans.

### 2. Reviewing Citations
- Click **Details** on any row to open the complete violation report.
- The review dialog displays:
  - High-Definition scene photo containing the vehicle.
  - Closed crop of the detected license plate.
  - AI confidence scores for both radar and plate recognition.
- Under **Officer Statement**, write any comments (e.g., "Clear daytime conditions. Plate text match confirmed.") and select:
  - **Approve / Issue citation**
  - **Dismiss / Reject Evidence**

### 3. Downloading Evidence Packet
- Click the **Download** icon on any violation row to export a PDF report.
- This file contains the complete tamper-proof record, SHA-256 validation signatures, scene photos, and officer remarks for traffic court proceedings.
